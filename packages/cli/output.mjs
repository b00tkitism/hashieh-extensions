import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { hostname } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

// Longer than the moment in which a lock has no owner yet.
const unknownOwner = 2000;
const runningOwner = 60000;

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== "ESRCH";
  }
}

/** The process that holds a lock, if it runs on this computer. */
async function ownerOf(lock) {
  const text = await readFile(join(lock, "owner"), "utf8").catch(() => "");
  const [pid, ...host] = text.split(" ");
  return host.join(" ") === hostname() ? Number(pid) : undefined;
}

function locked(message, lock) {
  return Object.assign(Error(message), { lock });
}

/**
 * Create the lock folder. Two builds often start together, because two
 * watchers see the same change, so wait for one that is running.
 */
async function acquire(lock, signal) {
  const started = Date.now();
  let known = started;
  let told = false;
  for (;;) {
    signal?.throwIfAborted();
    try {
      await mkdir(lock);
      return;
    } catch (error) {
      if (error.code !== "EEXIST") {
        throw error;
      }
    }
    const owner = await ownerOf(lock);
    const now = Date.now();
    if (owner) {
      known = now;
      // It removes its lock before it ends, so look again.
      if (!isRunning(owner) && (await ownerOf(lock)) === owner) {
        throw locked(
          `An interrupted build left ${lock}; recovery needed`,
          lock,
        );
      }
    }
    if (now - known > unknownOwner) {
      throw locked(
        `Build already in progress or recovery needed: ${lock}`,
        lock,
      );
    }
    // This process can be waiting for itself, if one build starts another.
    if (owner && (owner === process.pid || now - started > runningOwner)) {
      throw locked(
        `Build already in progress in process ${owner}: ${lock}`,
        lock,
      );
    }
    if (owner && !told && now - started > 1000) {
      told = true;
      console.error(`Waiting for another build, process ${owner}: ${lock}`);
    }
    await setTimeout(50, undefined, { signal });
  }
}

// Keep staging and backups on the destination filesystem. Creating this
// directory also locks the output until publication or rollback completes.
// `signal` stops the wait and the build, but not a publication that has begun.
export async function publishOutput(
  out,
  prepare,
  { lockName = ".build-lock", signal } = {},
) {
  await mkdir(out, { recursive: true });
  const temp = join(out, lockName);
  await acquire(temp, signal);
  const stage = join(temp, "next");
  const backup = join(temp, "previous");
  const moves = [];
  let cleanup = true;
  async function move(from, to) {
    await rename(from, to);
    moves.push({ from, to });
  }
  const owner = join(temp, "owner");
  try {
    await writeFile(owner, `${process.pid} ${hostname()}`);
    await mkdir(stage);
    await mkdir(backup);
    const { next, replace, commit, result } = await prepare(stage);
    signal?.throwIfAborted();
    for (const name of replace) {
      await move(join(out, name), join(backup, name));
    }
    for (const name of next) {
      await move(join(stage, name), join(out, name));
    }
    // Keep an existing catalog index readable until the final rename.
    if (commit) {
      await rename(join(stage, commit), join(out, commit));
    }
    return result;
  } catch (error) {
    // Keep recovery files if the filesystem also prevents rollback.
    cleanup = false;
    for (const { from, to } of moves.reverse()) {
      await rename(to, from);
    }
    cleanup = true;
    throw error;
  } finally {
    // Without an owner, the next build does not wait for this one.
    await rm(cleanup ? temp : owner, { recursive: true, force: true });
  }
}
