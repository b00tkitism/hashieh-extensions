import { existsSync, watch } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import {
  checkOutput,
  checkTogether,
  explain,
  publishFeed,
  stagePackages,
  writePackage,
} from "./build.mjs";
import { isSource } from "./catalog.mjs";

const generated =
  /^(?:dist|catalog|node_modules|\.git|\.affine-dev|\.dist-lock)(?:[\\/]|$)|(?:^|[\\/])\.build-lock(?:[\\/]|$)/;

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
  // Files outside these folders that the last build read, by their folder.
  const imported = new Map();
  let timer;
  let queue = Promise.resolve();
  let broken;

  async function rebuild() {
    if (stop.signal.aborted) {
      return;
    }
    const inputs = new Set();
    broken = undefined;
    const compiled = async (source, stage) => {
      try {
        return await writePackage(source, stage, { development: true, inputs });
      } catch (error) {
        broken = error;
        throw error;
      }
    };
    try {
      const [own, ...others] = await publishFeed(out, async (stage) => {
        const entries = [await compiled(folder, stage)];
        for (const path of extras) {
          entries.push(
            ...(sources.has(path)
              ? [await compiled(path, stage)]
              : await stagePackages(path, stage, entries[0].id)),
          );
        }
        const { dependencyErrors, conflicts } = checkTogether(stage, entries);
        if (dependencyErrors.length) {
          throw Error(
            `${dependencyErrors.join("\n")}\nAdd a required plugin with --with <folder|zip|catalog>`,
          );
        }
        for (const conflict of conflicts) {
          console.warn(`Warning: ${conflict}`);
        }
        return entries;
      });
      const more = others.length
        ? ` with ${others.map(({ id }) => id).join(", ")}`
        : "";
      console.log(`Rebuilt ${own.id}${more} in ${out}`);
    } finally {
      follow(inputs);
    }
  }
  const report = async (error) => console.error((await explain(error)).message);
  function change() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      queue = queue.then(rebuild).catch(report);
    }, 120);
  }
  function listen(path, options, listener) {
    return watch(path, { ...options, signal: stop.signal }, listener).on(
      "error",
      (error) => console.error(`Cannot watch ${path}: ${error.message}`),
    );
  }
  // Editors replace files, so watch the folder of an imported file.
  function follow(inputs) {
    for (const file of stop.signal.aborted ? [] : inputs) {
      if (
        [...sources.values()].some((dir) => file.startsWith(dir + sep)) ||
        file.includes(`${sep}node_modules${sep}`)
      ) {
        continue;
      }
      const parent = dirname(file);
      const names = imported.get(parent);
      if (names) {
        names.add(basename(file));
      } else if (existsSync(parent)) {
        const added = new Set([basename(file)]);
        imported.set(parent, added);
        listen(parent, {}, (_, name) => {
          if (!name || added.has(name)) {
            change();
          }
        });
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
      if (
        file &&
        !generated.test(file) &&
        !resolve(source, file).startsWith(output + sep)
      ) {
        change();
      }
    });
  }
  const first = rebuild();
  queue = first.catch(() => {});
  try {
    await first;
  } catch (error) {
    if (error !== broken) {
      finish();
      throw error;
    }
    await report(error);
    console.error("Waiting for changes");
  }
}
