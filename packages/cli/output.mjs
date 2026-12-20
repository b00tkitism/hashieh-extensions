import { mkdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";

// Keep staging and backups on the destination filesystem. Creating this
// directory also locks the output until publication or rollback completes.
export async function publishOutput(out, prepare, lockName = ".build-lock") {
  await mkdir(out, { recursive: true });
  const temp = join(out, lockName);
  try {
    await mkdir(temp);
  } catch (error) {
    if (error.code === "EEXIST") {
      throw Error(`Build already in progress or recovery needed: ${temp}`);
    }
    throw error;
  }
  const stage = join(temp, "next");
  const backup = join(temp, "previous");
  const moves = [];
  let cleanup = true;
  async function move(from, to) {
    await rename(from, to);
    moves.push({ from, to });
  }
  try {
    await mkdir(stage);
    await mkdir(backup);
    const { next, replace, commit, result } = await prepare(stage);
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
    if (cleanup) {
      await rm(temp, { recursive: true, force: true });
    }
  }
}
