import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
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
import { tokenFile } from "./serve.mjs";
import { isInside, watchSources } from "./watch.mjs";

const generated =
  /^(?:dist|catalog|node_modules|\.git|\.hashieh-dev|\.dist-lock)(?:[\\/]|$)|(?:^|[\\/])\.build-lock(?:[\\/]|$)/;

function checkSource(path) {
  if (!existsSync(join(path, "affine-plugin.json"))) {
    throw Error(`Missing affine-plugin.json in ${path}`);
  }
}

/**
 * Keep a development catalog up to date with a plugin and the plugins that it
 * needs. Rejects if the first build cannot succeed however the source changes.
 * Otherwise runs until `signal` is aborted, and reports later failures.
 * `published` runs after each successful build.
 */
export async function develop({
  folder,
  extras,
  out,
  signal: ended,
  published,
}) {
  // The real path of each source folder, and the output outside dist.
  const sources = new Map();
  let output;
  for (const path of [folder, ...extras.filter(isSource)]) {
    checkSource(path);
    const { source, target } = await checkOutput(path, out);
    sources.set(path, source);
    output = target;
  }
  const packages = extras.filter((path) => !sources.has(path));
  const failed = new AbortController();
  const signal = AbortSignal.any([ended, failed.signal]);
  // What `dev` writes, by output folder. Those folders can also hold sources,
  // and other processes can write some of them.
  const written = new Set(["index.json", "revision.json", tokenFile]);
  const feeds = new Map([[output, written]]);
  let timer;
  let queue = Promise.resolve();

  async function rebuild() {
    if (signal.aborted) {
      return;
    }
    // File times can be a little behind the clock.
    const started = Date.now() - 20;
    const inputs = { files: new Set(), wanted: new Set() };
    try {
      // Creating the output would create a folder that was moved away.
      for (const source of sources.values()) {
        checkSource(source);
      }
      const [own, ...others] = await publishFeed(
        out,
        async (stage) => {
          const entries = [];
          for (const source of sources.keys()) {
            entries.push(
              await writePackage(source, stage, {
                development: true,
                inputs,
                signal,
              }),
            );
          }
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
        signal,
      );
      await published?.();
      const more = others.length
        ? ` with ${others.map(({ id }) => id).join(", ")}`
        : "";
      console.log(`Rebuilt ${own.id}${more} in ${out}`);
    } finally {
      follow([...inputs.files, ...inputs.wanted], started);
    }
  }
  async function report(error) {
    if (!signal.aborted) {
      console.error((await explain(error)).message);
    }
  }
  // Nothing changes in the source when a lock is gone, so look for that.
  async function recover({ lock }) {
    while (lock && existsSync(lock) && !signal.aborted) {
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
  /** Whether `dev`, here or in another process, writes this name. */
  function isPublished(folder, name) {
    let names = feeds.get(folder);
    if (names?.has(name)) {
      return true;
    }
    // While a file is replaced, it is in one of the folders of the lock. Look
    // twice, because it can move past the place that is next.
    const places = ["", ".build-lock/next", ".build-lock/previous"];
    const read = (file) => {
      for (const place of [...places, ...places]) {
        const path = join(folder, place, file);
        if (existsSync(path)) {
          try {
            return JSON.parse(readFileSync(path));
          } catch {
            // It was moved after all, or is no JSON.
          }
        }
      }
      throw Error(`Missing ${file}`);
    };
    try {
      if (!Number.isSafeInteger(read("revision.json").time)) {
        return false;
      }
      const entries = read("index.json");
      // Names stay, for packages that leave the catalog.
      names ??= new Set(["index.json", "revision.json"]);
      for (const { id } of entries) {
        names.add(id).add(id + ".zip");
      }
      feeds.set(folder, names);
      return names.has(name);
    } catch {
      // It is no development catalog.
      return false;
    }
  }
  function isOutput(path) {
    for (const source of sources.values()) {
      if (isInside(path, source) && generated.test(relative(source, path))) {
        return true;
      }
    }
    for (let part = path; part !== dirname(part); part = dirname(part)) {
      if (isPublished(dirname(part), basename(part))) {
        // The author can ask for a package that another process builds.
        return (
          dirname(part) === output ||
          !packages.some((used) => path === used || isInside(path, used))
        );
      }
    }
    return false;
  }

  signal.addEventListener("abort", () => clearTimeout(timer));
  const follow = watchSources([...new Set(sources.values())], {
    ignore: isOutput,
    change,
    signal,
  });
  const first = rebuild();
  queue = first.catch(() => {});
  try {
    await first;
  } catch (error) {
    if (signal.aborted) {
      return;
    }
    if (!sourceErrors.has(error)) {
      failed.abort();
      throw error;
    }
    await report(error);
    console.error("Waiting for changes");
  }
}
