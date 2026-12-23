import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  watch,
} from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  checkOutput,
  checkTogether,
  explain,
  publishFeed,
  sourceErrors,
  stagePackages,
  writePackage,
} from "./build.mjs";
import { isSource } from "./catalog.mjs";

const generated =
  /^(?:dist|catalog|node_modules|\.git|\.affine-dev|\.dist-lock)(?:[\\/]|$)|(?:^|[\\/])\.build-lock(?:[\\/]|$)/;
const isInside = (path, folder) => path.startsWith(folder + sep);

/**
 * The first part of a path that exists or could be created next, in the real
 * folder, because a watcher does not look behind links.
 */
function nearest(path) {
  const parent = dirname(path);
  return existsSync(parent)
    ? join(realpathSync(parent), basename(path))
    : nearest(parent);
}

/** Also the files that an import of this path means if it is a folder. */
function candidates(path, seen = new Set()) {
  if (
    seen.has(path) ||
    !statSync(path, { throwIfNoEntry: false })?.isDirectory()
  ) {
    return [path];
  }
  seen.add(path);
  const manifest = join(path, "package.json");
  let main = [];
  try {
    const { browser, module, main: file } = JSON.parse(readFileSync(manifest));
    main = [browser, module, file].filter((name) => typeof name === "string");
  } catch {
    // It is missing or incomplete, and a change to it counts.
  }
  return [
    path,
    manifest,
    join(path, "index"),
    ...main.flatMap((name) => candidates(join(path, name), seen)),
  ];
}

/**
 * Keep a development catalog up to date with a plugin and the plugins that it
 * needs. Rejects if the first build cannot succeed however the source changes.
 * Otherwise runs until SIGINT or SIGTERM, and reports later failures.
 */
export async function develop({ folder, extras, out }) {
  // The real path of each source folder, and the output outside dist.
  const sources = new Map();
  let output;
  for (const path of [folder, ...extras.filter(isSource)]) {
    if (!existsSync(join(path, "affine-plugin.json"))) {
      throw Error(`Missing affine-plugin.json in ${path}`);
    }
    const { source, target } = await checkOutput(path, out);
    sources.set(path, source);
    output = target;
  }
  const stop = new AbortController();
  // The output folder can also hold sources, so know what is written there.
  const written = new Set(["index.json", "revision.json"]);
  // Names of imported files outside the source folders, by their folder.
  const imported = new Map();
  let timer;
  let queue = Promise.resolve();

  async function rebuild() {
    if (stop.signal.aborted) {
      return;
    }
    // File times can be a little behind the clock.
    const started = Date.now() - 20;
    const inputs = { files: new Set(), wanted: new Set() };
    try {
      const [own, ...others] = await publishFeed(
        out,
        async (stage) => {
          const entries = [];
          for (const source of sources.keys()) {
            entries.push(
              await writePackage(source, stage, {
                development: true,
                inputs,
                signal: stop.signal,
              }),
            );
          }
          const packages = extras.filter((path) => !sources.has(path));
          await stagePackages(packages, stage, entries, true);
          const { dependencyErrors, conflicts } = checkTogether(stage, entries);
          if (dependencyErrors.length) {
            throw Error(
              `${dependencyErrors.join("\n")}\nAdd a required plugin with --with <folder|zip|catalog>`,
            );
          }
          for (const conflict of conflicts) {
            console.warn(`Warning: ${conflict}`);
          }
          for (const { id } of entries) {
            written.add(id).add(id + ".zip");
          }
          return entries;
        },
        stop.signal,
      );
      const more = others.length
        ? ` with ${others.map(({ id }) => id).join(", ")}`
        : "";
      console.log(`Rebuilt ${own.id}${more} in ${out}`);
      follow(inputs.files, started);
    } catch (error) {
      const wanted = [...inputs.wanted].flatMap((path) => candidates(path));
      follow([...inputs.files, ...wanted], started);
      throw error;
    }
  }
  async function report(error) {
    if (!stop.signal.aborted) {
      console.error((await explain(error)).message);
    }
  }
  // Nothing changes in the source when a lock is gone, so look for that.
  async function recover({ lock }) {
    while (lock && existsSync(lock) && !stop.signal.aborted) {
      await sleep(200);
    }
    if (lock) {
      change();
    }
  }
  function change() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      queue = queue.then(rebuild).catch(async (error) => {
        await report(error);
        await recover(error);
      });
    }, 120);
  }
  function listen(path, options, listener) {
    return watch(path, { ...options, signal: stop.signal }, listener).on(
      "error",
      (error) => console.error(`Cannot watch ${path}: ${error.message}`),
    );
  }
  function isOutput(path) {
    return (
      (isInside(path, output) &&
        written.has(relative(output, path).split(sep)[0])) ||
      [...sources.values()].some(
        (dir) => isInside(path, dir) && generated.test(relative(dir, path)),
      )
    );
  }
  // Editors replace files, so watch the folder of an imported file.
  function watchNames(parent) {
    const names = new Set();
    const matches = (changed) =>
      !isOutput(join(parent, changed)) &&
      [...names].some(
        (name) => changed === name || changed.startsWith(name + "."),
      );
    const watcher = listen(parent, {}, (_, changed) => {
      if (!changed || matches(changed)) {
        change();
      }
    });
    return { inode: statSync(parent).ino, names, matches, watcher };
  }
  /**
   * Watch files outside the source folders. One that does not exist can get
   * any extension, and its folder can be missing too.
   */
  function follow(files, started) {
    if (stop.signal.aborted) {
      return;
    }
    // A folder that was replaced has lost its watcher.
    for (const [parent, { inode, watcher }] of imported) {
      if (statSync(parent, { throwIfNoEntry: false })?.ino !== inode) {
        watcher.close();
        imported.delete(parent);
      }
    }
    const added = new Set();
    for (const file of files) {
      const path = nearest(file);
      if (
        [...sources.values()].some((dir) => isInside(path, dir)) ||
        file.includes(`${sep}node_modules${sep}`)
      ) {
        continue;
      }
      const parent = dirname(path);
      // TypeScript lets "./a.js" stand for a.ts.
      const name = existsSync(path)
        ? basename(path)
        : basename(path).replace(/\.[cm]?jsx?$/, "");
      try {
        if (!imported.has(parent)) {
          imported.set(parent, watchNames(parent));
        }
        const { names } = imported.get(parent);
        if (!names.has(name)) {
          names.add(name);
          added.add(parent);
        }
      } catch (error) {
        console.error(`Cannot watch ${parent}: ${error.message}`);
      }
    }
    // The build can have missed a change from before the watcher.
    for (const parent of added) {
      const { matches } = imported.get(parent);
      const missed = readdirSync(parent).some((name) => {
        const file = matches(name) && join(parent, name);
        const info = file && statSync(file, { throwIfNoEntry: false });
        return info?.ctimeMs >= started;
      });
      if (missed) {
        change();
      }
    }
  }

  function finish() {
    clearTimeout(timer);
    stop.abort();
  }
  // Let a running build finish, so that it does not leave its lock behind.
  process.once("SIGINT", finish);
  process.once("SIGTERM", finish);
  for (const source of sources.values()) {
    listen(source, { recursive: true }, (_, file) => {
      if (file && !isOutput(join(source, file))) {
        change();
      }
    });
  }
  const first = rebuild();
  queue = first.catch(() => {});
  try {
    await first;
  } catch (error) {
    if (stop.signal.aborted) {
      return;
    }
    if (!sourceErrors.has(error)) {
      finish();
      throw error;
    }
    await report(error);
    console.error("Waiting for changes");
  }
}
