import { build, formatMessages } from "esbuild";
import { zipSync } from "fflate";
import { createHash } from "node:crypto";
import { writeFile, mkdir, lstat, readdir, realpath } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import semver from "semver";
import {
  collectFiles,
  encodeCatalog,
  findPackages,
  isSource,
  limits,
  localReference,
  readBounded,
  keepReleases,
  readIndexedPackage,
  readPackage,
  typesFile,
  validId,
  verifyArchive,
} from "./catalog.mjs";
import { diagnose } from "./doctor.mjs";
import { checkIsolatedPackage, isolatedSource } from "./isolated.mjs";
import {
  findConflicts,
  referencedFiles,
  validateManifest,
} from "./manifest.mjs";
import { publishOutput } from "./output.mjs";
import { resolveShared } from "./shared-modules.mjs";
import { scopeModules, usesModules, writeStyles } from "./styles.mjs";

/** Failures that a change to the plugin's own files can end. */
export const sourceErrors = new WeakSet();

async function fromSource(work) {
  try {
    return await work();
  } catch (error) {
    sourceErrors.add(error);
    throw error;
  }
}

async function statIfPresent(file) {
  try {
    return await lstat(file);
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
}
const exists = async (file) => Boolean(await statIfPresent(file));
export function rewrite(tier, renderer = true) {
  return {
    name: "affine-shared-modules",
    setup(builder) {
      builder.onResolve(
        {
          filter:
            /^(?:react(?:-dom)?|lit(?:-html|-element)?|@lit\/reactive-element|yjs|zod|@preact\/signals-core|@blocksuite|@affine|@affine-ext\/host|@toeverything\/infra)(?:\/|$)/,
        },
        ({ path, resolveDir }) => {
          if (!renderer) {
            if (
              /^@(?:affine|affine-ext\/host|blocksuite|toeverything\/infra)(?:\/|$)/.test(
                path,
              )
            ) {
              throw Error(`Host modules require a renderer: ${path}`);
            }
            return;
          }
          const found = resolveShared(path, { tier, resolveDir });
          return found && { ...found, namespace: "shared" };
        },
      );
      builder.onLoad({ filter: /.*/, namespace: "shared" }, ({ path }) => ({
        contents: `module.exports=globalThis.__AFFINE_EXT__.modules[${JSON.stringify(path)}]`,
      }));
    },
  };
}

/** esbuild names files from the plugin's folder. Name them from this one. */
function fromHere(messages, dir) {
  const locations = messages.flatMap(({ location, notes }) => [
    location,
    ...notes.map((note) => note.location),
  ]);
  for (const location of new Set(locations)) {
    if (location && (location.namespace || "file") === "file") {
      location.file = relative(process.cwd(), resolve(dir, location.file));
    }
  }
}

/** Show esbuild's list of problems with the source lines they are about. */
export async function explain(error) {
  if (!error?.errors?.[0]?.text) {
    return error;
  }
  const lines = await format("error", error.errors);
  const [title] = error.message.split("\n");
  return Object.assign(Error(`${title}\n${lines}`), { stack: error.stack });
}

async function format(kind, messages) {
  const lines = await formatMessages(messages, {
    kind,
    color: process.stderr.isTTY,
  });
  return lines.join("").trimEnd();
}

// Images and fonts named in CSS. A plugin has no URL that CSS could use.
const loader = Object.fromEntries(
  "png jpg jpeg gif webp avif svg woff woff2 ttf otf"
    .split(" ")
    .map((type) => ["." + type, "dataurl"]),
);

/**
 * Note every file that a build reads, also if it fails, and the relative paths
 * that it looks for, because a missing file has no other name.
 */
function recordInputs({ files, wanted }) {
  return {
    name: "record-inputs",
    setup(builder) {
      builder.onResolve({ filter: /.*/ }, ({ path, kind, resolveDir }) => {
        const css = kind === "import-rule" || kind === "url-token";
        if (/^\.{0,2}\//.test(path) || /^\.{1,2}$/.test(path) || css) {
          if (!/^(?:[a-z][a-z\d+.-]+:|\/\/|#)/i.test(path)) {
            wanted.add(resolve(resolveDir, path));
            wanted.add(resolve(resolveDir, path.replace(/[?#].*$/, "")));
          }
        }
        return undefined;
      });
      builder.onLoad({ filter: /.*/, namespace: "file" }, ({ path }) => {
        files.add(path);
        return undefined;
      });
    },
  };
}

// A CommonJS or lazily imported file in a bundle: __commonJS({ "file"() {} })
// or, for a file that awaits at the top, __esm({ async "file"() {} })
const wrapperName =
  /(\b__(?:commonJS|esm)\d*\(\{\s*(?:async(?![\w$])\s*)?)("(?:[^"\\\n]|\\.)+"|'(?:[^'\\\n]|\\.)+'|[\w$]+)(?=\()/g;

/**
 * Unless it shortens names itself, esbuild labels such files with their path,
 * which depends on the computer. The code uses the first key, whatever it is.
 * Keep the length, because a source map counts columns.
 */
function withoutPaths(code) {
  return code.replace(wrapperName, (_, start, name) => {
    // A quote also parts the name from `async`.
    const label = start.endsWith("async") ? " m" : "m";
    return start + label.padEnd(name.length);
  });
}

/**
 * Bundle one entry point. Shortened names of CSS modules would be the same in
 * every plugin, so with modules only the script's names are shortened.
 */
async function bundle(id, options, inputs) {
  const result = await build({
    ...options,
    plugins: [...(inputs ? [recordInputs(inputs)] : []), ...options.plugins],
  });
  if (!usesModules(result.metafile.inputs)) {
    return result;
  }
  const { minify, footer, plugins, outfile, target, sourcemap } = options;
  const { outputFiles } = await build({
    ...options,
    minify: false,
    minifySyntax: minify,
    minifyWhitespace: minify,
    footer: minify ? {} : footer,
    plugins: [...plugins, scopeModules(id)],
  });
  if (minify) {
    const index = outputFiles.findIndex(({ path }) => path === outfile);
    const script = await build({
      stdin: {
        contents: withoutPaths(outputFiles[index].text),
        resolveDir: dirname(outfile),
        sourcefile: basename(outfile),
      },
      format: "esm",
      logLevel: "silent",
      write: false,
      minify,
      footer,
      outfile,
      target,
      sourcemap,
    });
    outputFiles[index] = script.outputFiles[0];
  }
  return { ...result, outputFiles };
}

/**
 * `development` keeps the code readable. It and `sourcemap` add a source map
 * and a name for the debugger. `inputs` receives what the build reads.
 * `signal` stops a build that has not been published yet.
 */
async function compileTo(
  dir,
  dist,
  { development = false, sourcemap = development, inputs } = {},
) {
  const m = JSON.parse(
    readBounded(join(dir, "affine-plugin.json"), limits.manifest),
  );
  validateManifest(m);
  if (m.tier === "isolated") {
    const { bytes } = isolatedSource(dir, m);
    await mkdir(dist);
    await writeFile(join(dist, "program.json"), bytes);
    return m;
  }
  const renderer = (await exists(join(dir, "renderer.ts")))
    ? "renderer.ts"
    : "renderer.tsx";
  if (!(await statIfPresent(join(dir, renderer)))?.isFile()) {
    throw Error(`Missing renderer source in ${dir}`);
  }
  await mkdir(dist);
  const opts = {
    // The same source gives the same bytes, wherever the command runs.
    absWorkingDir: dir,
    bundle: true,
    target: "es2022",
    minify: !development,
    format: "esm",
    jsx: "automatic",
    logLevel: "silent",
    loader,
    // esbuild would choose from its minify options, which differ per step.
    define: {
      "process.env.NODE_ENV": development ? '"development"' : '"production"',
    },
    // The app imports verified bytes, so a map in its own file has no URL.
    sourcemap: sourcemap && "inline",
  };
  let importedStyles;
  let ownStyles = await exists(join(dir, "style.css"));
  const sources = new Map([["renderer", renderer]]);
  if (await exists(join(dir, "worker.ts"))) {
    sources.set("worker", "worker.ts");
  }
  if ((await statIfPresent(join(dir, "workers")))?.isDirectory()) {
    for (const file of (await readdir(join(dir, "workers"))).sort()) {
      if (file.endsWith(".ts") && !file.endsWith(".d.ts")) {
        sources.set(`workers/${file.slice(0, -3)}`, `workers/${file}`);
      }
    }
  }
  for (const [name, source] of sources) {
    const file = join(dir, source);
    const outfile = join(dir, "dist", name + ".js");
    const building = bundle(
      m.id,
      {
        ...opts,
        entryPoints: [file],
        // The paths in a source map start here, not in the staging folder.
        outfile,
        write: false,
        metafile: true,
        footer: sourcemap
          ? { js: `//# sourceURL=affine-plugin://${m.id}/dist/${name}.js` }
          : {},
        platform: "browser",
        plugins: [rewrite(m.tier, name === "renderer")],
      },
      inputs,
    );
    const { metafile, outputFiles, warnings } = await building.catch(
      (error) => {
        fromHere(error.errors ?? [], dir);
        throw error;
      },
    );
    fromHere(warnings, dir);
    const own = warnings.filter(
      (w) => w.pluginName === "affine-shared-modules",
    );
    for (const text of new Set(own.map((warning) => warning.text))) {
      console.warn(text);
    }
    const others = warnings.filter((warning) => !own.includes(warning));
    if (others.length) {
      console.warn(await format("warning", others));
    }
    for (const { path, contents } of outputFiles) {
      if (path === outfile) {
        const target = join(dist, name + ".js");
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, contents);
      } else if (name === "renderer") {
        importedStyles = contents;
        // It is already included if the renderer imports it too.
        ownStyles &&= !Object.keys(metafile.inputs).some(
          (path) => resolve(dir, path) === join(dir, "style.css"),
        );
      } else {
        throw Error(`${source} imports CSS, but a worker has no page to style`);
      }
    }
  }
  await writeStyles(dir, dist, opts, importedStyles, ownStyles);
  return m;
}

// Different catalogs may build the same plugin. Keep the source locked until
// the package has read this build's files, and replace dist as a single unit.
async function buildPlugin(dir, consume, options) {
  const source = await realpath(dir);
  return publishOutput(
    source,
    async (stage) => {
      const current = await statIfPresent(join(source, "dist"));
      if (current && !current.isDirectory()) {
        throw Error("dist must be a directory");
      }
      const manifest = await fromSource(() =>
        compileTo(source, join(stage, "dist"), options),
      );
      return {
        next: ["dist"],
        replace: current ? ["dist"] : [],
        result: await consume(manifest, stage),
      };
    },
    { lockName: ".dist-lock", signal: options?.signal },
  );
}

export function compile(dir, options) {
  return buildPlugin(dir, (manifest) => manifest, options);
}

async function packageNames(dir, manifest, stage) {
  const names = new Set(collectFiles(stage, ["dist"]));
  names.add("affine-plugin.json");
  for (const name of referencedFiles(manifest)) {
    names.add(name);
  }
  for (const name of ["THIRD-PARTY.txt", typesFile]) {
    if (await exists(join(dir, name))) {
      names.add(name);
    }
  }
  const folders = [];
  if (await exists(join(dir, "assets"))) {
    if (!(await lstat(join(dir, "assets"))).isDirectory()) {
      throw Error("Expected an assets directory");
    }
    folders.push("assets");
  }
  return collectFiles(dir, folders, names);
}

/** Where this folder is or will be, after following links. */
async function realTarget(path) {
  try {
    return await realpath(path);
  } catch (error) {
    if (error.code !== "ENOENT" || path === dirname(path)) {
      throw error;
    }
    return join(await realTarget(dirname(path)), basename(path));
  }
}

/** Compilation replaces dist, and packaging recursively collects assets. */
export async function checkOutput(dir, out) {
  const [source, target] = await Promise.all([realpath(dir), realTarget(out)]);
  const [folder] = relative(source, target).split(sep);
  if (folder === "dist" || folder === "assets") {
    throw Error(`Cannot build plugin output inside ${folder}`);
  }
  return { source, target };
}

export async function writePackage(dir, out, options) {
  const { source } = await checkOutput(dir, out);
  return buildPlugin(
    source,
    (manifest, generated) =>
      fromSource(() => stagePackage(source, out, manifest, generated)),
    options,
  );
}

async function stagePackage(dir, out, m, generated) {
  const names = await packageNames(dir, m, generated);
  const files = readPackage(dir, names, generated);
  if (!isDeepStrictEqual(JSON.parse(files.get("affine-plugin.json")), m)) {
    throw Error("Manifest changed during compilation");
  }
  const local = localReference(files.get(typesFile)?.toString() ?? "");
  if (local) {
    throw Error(
      `${typesFile} is published alone, so it cannot import a file: ${local}`,
    );
  }
  return stageFiles(out, m, files);
}

const sha = (b) => createHash("sha256").update(b).digest("hex");

/** Write a package and its ZIP, and return its entry for the index. */
async function stageFiles(out, m, files, zip, signature) {
  checkIsolatedPackage(m, files);
  // DOS timestamps in ZIPs use local time. Use the same calendar date in
  // every timezone and a fixed entry order so identical builds hash equally.
  const bytes =
    zip ?? zipSync(Object.fromEntries(files), { mtime: new Date(2000, 0, 1) });
  if (bytes.length > limits.package) {
    throw Error("Plugin ZIP too large");
  }
  const entry = {
    id: m.id,
    version: m.version,
    ...(m.requiredFeatures && { requiredFeatures: m.requiredFeatures }),
    sha256: sha(files.get(m.main)),
    zipSha256: sha(bytes),
    files: Object.fromEntries(
      [...files].map(([name, body]) => [name, sha(body)]),
    ),
    ...(signature && { signature }),
  };
  // Validate before replacing the previous build. Publish the exact bytes
  // used for the archive and its hashes, even if a source changes meanwhile.
  encodeCatalog([entry]);
  const target = join(out, m.id);
  if (await exists(target)) {
    throw Error(`${m.id} is given more than once`);
  }
  await mkdir(target);
  for (const [name, body] of files) {
    const file = join(target, name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body, { flag: "wx" });
  }
  await writeFile(join(out, m.id + ".zip"), bytes, { flag: "wx" });
  return entry;
}

/**
 * Add packages that are already built to those in `entries`. Catalogs can share
 * a dependency, so the same package may be given again. `useFirst` also allows
 * a different copy, but prefers what `entries` held already.
 */
export async function stagePackages(paths, out, entries, useFirst = false) {
  const built = new Set(entries.map(({ id }) => id));
  for (const path of paths) {
    for (const { id, read } of findPackages(path)) {
      if (useFirst && built.has(id)) {
        continue;
      }
      const { manifest, files, zip, signature } = read();
      const first = entries.find((entry) => entry.id === id);
      if (!first) {
        entries.push(await stageFiles(out, manifest, files, zip, signature));
        continue;
      }
      const digests = Object.fromEntries(
        [...files].map(([name, body]) => [name, sha(body)]),
      );
      const same = isDeepStrictEqual(digests, first.files);
      if (useFirst) {
        if (!same) {
          console.warn(
            `Warning: ${id} is given more than once. Not using the different copy in ${path}`,
          );
        }
      } else if (!same || (zip && sha(zip) !== first.zipSha256)) {
        throw Error(`${id} is given more than once, and the copies differ`);
      }
    }
  }
}

export async function packagePlugin(dir, out, options) {
  const [entry] = await publish(
    out,
    "pack",
    async (stage) => [await writePackage(dir, stage, options)],
    options?.signal,
  );
  return entry;
}

/**
 * Plugins whose files differ from the catalog that this one replaces, while the
 * version is not higher. AFFiNE warns users about such an update.
 */
function sameVersions(previous, entries) {
  return entries.flatMap(({ id, version, files }) => {
    const old = previous.find((entry) => entry.id === id);
    return semver.valid(old?.version) &&
      old.files &&
      !semver.gt(version, old.version) &&
      !isDeepStrictEqual(files, old.files)
      ? [`${id} ${version} differs from ${old.version} in the last catalog`]
      : [];
  });
}

/** What stops these packages from running together. */
export function checkTogether(stage, entries) {
  const manifests = entries.map(({ id }) =>
    JSON.parse(
      readBounded(join(stage, id, "affine-plugin.json"), limits.manifest),
    ),
  );
  const { dependencyErrors } = diagnose(manifests);
  return { dependencyErrors, conflicts: findConflicts(manifests) };
}

/**
 * Build plugin folders and add built packages to one catalog. `source` treats
 * every path as a plugin folder. Without `sameVersion`, changed files need a
 * higher version than in the catalog that this one replaces.
 */
export function packageCatalog(
  paths,
  out,
  { source = false, sameVersion = true, keep, ...options } = {},
) {
  const populate = async (stage, previous) => {
    const entries = [];
    const built = [];
    for (const path of paths) {
      if (source || isSource(path)) {
        entries.push(await writePackage(path, stage, options));
      } else {
        built.push(path);
      }
    }
    await stagePackages(built, stage, entries);
    for (const { id } of entries) {
      console.log(id);
    }
    const unchanged = sameVersions(previous, entries);
    if (unchanged.length && !sameVersion) {
      throw Error(
        `${unchanged.join("\n")}\nRaise the version, or pass --allow-same-version`,
      );
    }
    // A marketplace can add the rest, so this can be intended.
    const { dependencyErrors, conflicts } = checkTogether(stage, entries);
    for (const problem of [...unchanged, ...dependencyErrors, ...conflicts]) {
      console.warn(`Warning: ${problem}`);
    }
    return entries;
  };
  return buildCatalog(out, populate, options.signal, { keep });
}

/**
 * `keep` limits how many earlier releases of each plugin the catalog retains.
 * A catalog that has some keeps the newest five if it is not given.
 */
export function buildCatalog(out, populate, signal, { keep } = {}) {
  return publish(out, "all", populate, signal, keep);
}

/** Replace a development catalog. The first entry is the plugin it is for. */
export function publishFeed(out, populate, signal) {
  return publish(out, "dev", populate, signal);
}

function packagePaths(entries) {
  if (!Array.isArray(entries) || entries.length > limits.plugins) {
    throw Error("Expected a bounded plugin catalog array");
  }
  const paths = new Set();
  for (const { id } of entries) {
    if (!validId(id) || paths.has(id) || paths.has(id + ".zip")) {
      throw Error(`Invalid or duplicate plugin: ${id}`);
    }
    paths.add(id);
    paths.add(id + ".zip");
  }
  return paths;
}

// An ID can also name a source tree or an unrelated ZIP. Only replace a
// complete output pair, including when retiring an ID from the old index.
async function checkDestination(out, id) {
  const dir = join(out, id);
  const zip = dir + ".zip";
  const folder = await statIfPresent(dir);
  const archive = await statIfPresent(zip);
  if (!folder && !archive) {
    return false;
  }
  if (!folder?.isDirectory() || !archive?.isFile()) {
    throw Error(`Plugin output collision: ${dir}`);
  }
  const files = readPackage(dir, collectFiles(dir, [""]));
  const manifest = files.get("affine-plugin.json");
  if (!manifest || JSON.parse(manifest).id !== id) {
    throw Error(`Plugin output collision: ${dir}`);
  }
  verifyArchive(id, readBounded(zip, limits.package), files);
  return true;
}

// A standalone pack has no index. Only a full build may retire indexed IDs.
async function preparePublication(out, stage, mode, populate, keep) {
  const index = join(out, "index.json");
  const revision = join(out, "revision.json");
  const development = await exists(revision);
  const indexed = await exists(index);
  if (
    (mode === "all" && development) ||
    (mode === "dev" && indexed !== development)
  ) {
    throw Error(
      development
        ? `${out} is a development catalog. Pass another folder with --out`
        : `${out} is not a development catalog. Use a separate development catalog directory, with --out`,
    );
  }
  const previous = indexed ? JSON.parse(readBounded(index, limits.index)) : [];
  const old = packagePaths(previous);
  const entries = await populate(stage, previous);
  const next = packagePaths(entries);
  const replace = new Set();
  if (mode === "pack") {
    for (const name of next) {
      if (old.has(name)) {
        throw Error(
          `Cannot overwrite indexed plugin ${name}. ${
            development
              ? `${out} is a development catalog. Pass another folder with --out`
              : "Rebuild the catalog, or pass another folder with --out"
          }`,
        );
      }
    }
  } else {
    // A new release must not make an unsafe one valid again.
    for (const entry of entries) {
      const { revoked } = previous.find(({ id }) => id === entry.id) ?? {};
      if (revoked) {
        entry.revoked ??= revoked;
      }
    }
    if (mode === "all") {
      keepReleases({ out, stage, previous, entries, keep });
    }
    await writeFile(join(stage, "index.json"), encodeCatalog(entries, true));
    // A catalog can also contain packages copied from a separate build.
    // Verify the staged bytes before moving any part of the old catalog.
    for (const entry of entries) {
      const { bytes } = readIndexedPackage(stage, entry);
      const names = collectFiles(join(stage, entry.id), [""]);
      if (names.length !== bytes.size) {
        throw Error(`Unlisted files in staged package: ${entry.id}`);
      }
    }
  }
  if (mode === "dev") {
    if (indexed) {
      const { time, id } = JSON.parse(readBounded(revision, 1024));
      const owner = id ?? (previous.length === 1 && previous[0].id);
      if (!Number.isSafeInteger(time) || owner !== entries[0].id) {
        throw Error(
          `${out} is for ${owner || "another plugin"}. Use a separate development catalog directory, with --out`,
        );
      }
    }
    await writeFile(
      join(stage, "revision.json"),
      JSON.stringify({ time: Date.now(), id: entries[0].id }),
    );
    for (const name of ["index.json", "revision.json"]) {
      next.add(name);
      if (indexed) {
        replace.add(name);
      }
    }
  }
  const owned = mode === "pack" ? entries : [...previous, ...entries];
  for (const id of new Set(owned.map((entry) => entry.id))) {
    if (await checkDestination(out, id)) {
      replace.add(id);
      replace.add(id + ".zip");
    }
  }
  // All earlier releases are in one folder, which is replaced as a whole.
  if (mode === "all") {
    const releases = join(out, "releases");
    const owned = previous.some((entry) => entry.releases?.length);
    if (await exists(join(stage, "releases"))) {
      if (!owned && (await exists(releases))) {
        throw Error(`Plugin output collision: ${releases}`);
      }
      next.add("releases");
    }
    if (owned && (await exists(releases))) {
      replace.add("releases");
    }
  }
  return {
    result: entries,
    next,
    replace,
    commit: mode === "all" ? "index.json" : undefined,
  };
}

function publish(out, mode, populate, signal, keep) {
  return publishOutput(
    out,
    (stage) => preparePublication(out, stage, mode, populate, keep),
    { signal },
  );
}

// The command is bin.mjs. Older instructions run this file. The command
// imports it again, so waiting here would never end.
if (import.meta.main) {
  void import("./bin.mjs");
}
