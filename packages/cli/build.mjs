#!/usr/bin/env node
import { build } from "esbuild";
import { zipSync } from "fflate";
import { createHash } from "node:crypto";
import {
  readFile,
  writeFile,
  mkdir,
  lstat,
  readdir,
  opendir,
  cp,
  rm,
  realpath,
} from "node:fs/promises";
import { watch } from "node:fs";
import { dirname, resolve, join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import ts from "typescript";
import {
  encodeCatalog,
  limits,
  readBounded,
  readPackage,
  validId,
  verifyArchive,
} from "./catalog.mjs";
import { publishOutput } from "./output.mjs";

export const shared = new Set([
  "react",
  "react-dom/client",
  "react/jsx-runtime",
  "lit",
  "lit/static-html.js",
  "yjs",
  "zod",
  "@preact/signals-core",
  "@toeverything/infra",
  "@blocksuite/affine/ext-loader",
  "@blocksuite/affine/std",
  "@blocksuite/affine/std/inline",
  "@blocksuite/affine/store",
]);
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
            /^(?:react(?:-dom)?|lit(?:-html|-element)?|@lit|yjs|zod|@preact\/signals-core|@blocksuite|@affine|@affine-ext\/host|@toeverything\/infra)(?:\/|$)/,
        },
        ({ path }) => {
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
          if (!shared.has(path)) {
            throw Error(`Unlisted shared module: ${path}`);
          }
          if (
            tier === "stable" &&
            /^@(?:blocksuite|toeverything)\//.test(path)
          ) {
            throw Error(`Internals tier required: ${path}`);
          }
          return { path, namespace: "shared" };
        },
      );
      builder.onLoad({ filter: /.*/, namespace: "shared" }, ({ path }) => ({
        contents: `module.exports=globalThis.__AFFINE_EXT__.modules[${JSON.stringify(path)}]`,
      }));
    },
  };
}
async function nodeTypes(file, dir) {
  const program = ts.createProgram([file], {
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    declaration: true,
    emitDeclarationOnly: true,
    skipLibCheck: true,
    rootDir: dir,
    outDir: join(dir, "dist"),
  });
  const result = program.emit();
  if (result.emitSkipped) {
    throw Error("Could not generate Node declarations");
  }
  await writeFile(
    join(dir, "dist/rpc.d.ts"),
    `export type RPC = import('@affine-ext/api').NodeAPI<typeof import('./node.js')>;\n`,
  );
}
export async function compile(dir) {
  dir = resolve(dir);
  const m = JSON.parse(
    readBounded(join(dir, "affine-plugin.json"), limits.manifest),
  );
  if (
    !validId(m.id) ||
    m.main !== "dist/renderer.js" ||
    !["stable", "internals"].includes(m.tier) ||
    (m.node && m.node !== "dist/node.js")
  ) {
    throw Error("Invalid manifest");
  }
  const checkIcon = (value) => {
    if (
      value !== undefined &&
      (typeof value !== "string" ||
        value.length > 2048 ||
        !/^[Mm][MmLlHhVvCcSsQqTtAaZz\d.,\s+-]*$/.test(value))
    ) {
      throw Error("Expected SVG path data");
    }
  };
  checkIcon(m.icon);
  const commands = new Set();
  for (const command of m.contributes?.commands ?? []) {
    checkIcon(command.icon);
    if (
      typeof command.id !== "string" ||
      !/^[\w.-]+$/.test(command.id) ||
      typeof command.title !== "string" ||
      !command.title ||
      command.title.length > 200 ||
      commands.has(command.id)
    ) {
      throw Error(`Missing or duplicate command: ${command.id}`);
    }
    commands.add(command.id);
    if (command.editor === undefined) {
      continue;
    }
    if (!command.editor || typeof command.editor !== "object") {
      throw Error(`Invalid editor context: ${command.id}`);
    }
    const { surfaces, write, selection, flavours, aliases } = command.editor;
    const names = (value) =>
      Array.isArray(value) &&
      value.every((n) => typeof n === "string" && n.length && n.length <= 200);
    if (
      (command.editor.title !== undefined && !names([command.editor.title])) ||
      (selection !== undefined &&
        !["text", "caret", "block"].includes(selection)) ||
      (flavours !== undefined && (!names(flavours) || !flavours.length)) ||
      (aliases !== undefined && !names(aliases)) ||
      (write !== undefined && typeof write !== "boolean")
    ) {
      throw Error(`Invalid editor context: ${command.id}`);
    }
    if (
      !Array.isArray(surfaces) ||
      !surfaces.length ||
      surfaces.some(
        (s) => !["toolbar", "more", "slash", "mobile"].includes(s),
      ) ||
      new Set(surfaces).size !== surfaces.length ||
      (surfaces.includes("toolbar") && surfaces.includes("more"))
    ) {
      throw Error(`Invalid editor surfaces: ${command.id}`);
    }
    if (write && !m.capabilities?.includes("workspace.write")) {
      throw Error(`${command.id} requires workspace.write`);
    }
  }
  const renderer = (await exists(join(dir, "renderer.ts")))
    ? "renderer.ts"
    : "renderer.tsx";
  if (!(await statIfPresent(join(dir, renderer)))?.isFile()) {
    throw Error(`Missing renderer source in ${dir}`);
  }
  await rm(join(dir, "dist"), { recursive: true, force: true });
  await mkdir(join(dir, "dist"), { recursive: true });
  const opts = {
    bundle: true,
    target: "es2022",
    minify: true,
    format: "esm",
    jsx: "automatic",
    logLevel: "silent",
  };
  for (const name of ["renderer", "worker", "node"]) {
    const file = join(dir, name === "renderer" ? renderer : name + ".ts");
    if (
      (name === "worker" && !(await exists(file))) ||
      (name === "node" && !m.node)
    ) {
      continue;
    }
    const node = name === "node";
    await build({
      ...opts,
      entryPoints: [file],
      outfile: join(dir, "dist", name + ".js"),
      platform: node ? "node" : "browser",
      plugins: [rewrite(m.tier, name === "renderer")],
    });
    if (node) {
      await nodeTypes(file, dir);
    }
  }
  if (await exists(join(dir, "style.css"))) {
    await cp(join(dir, "style.css"), join(dir, "dist/style.css"));
  }
  return m;
}
async function packageNames(dir, manifest) {
  const names = new Set(["affine-plugin.json"]);
  const settings = manifest.contributes?.settings?.$ref;
  if (settings !== undefined) {
    if (typeof settings !== "string") {
      throw Error("Invalid settings path");
    }
    names.add(settings.replace(/^\.\//, ""));
  }
  if (await exists(join(dir, "THIRD-PARTY.txt"))) {
    names.add("THIRD-PARTY.txt");
  }
  const folders = ["dist"];
  if (await exists(join(dir, "assets"))) {
    if (!(await lstat(join(dir, "assets"))).isDirectory()) {
      throw Error("Expected an assets directory");
    }
    folders.push("assets");
  }
  return collectFiles(dir, folders, names);
}

async function collectFiles(dir, folders, names = new Set()) {
  let directories = 0;
  async function collect(folder) {
    if (++directories > limits.files) {
      throw Error("Too many plugin directories");
    }
    for await (const entry of await opendir(join(dir, folder))) {
      const name = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await collect(name);
      } else if (entry.isFile()) {
        names.add(name);
        if (names.size > limits.files) {
          throw Error("Too many files in plugin");
        }
      } else {
        throw Error(`Unsupported package file: ${name}`);
      }
    }
  }
  for (const folder of folders) {
    await collect(folder);
  }
  return [...names].sort();
}

async function writePackage(dir, out) {
  // Compilation cleans dist, and packaging recursively collects assets.
  const [source, stage] = await Promise.all([realpath(dir), realpath(out)]);
  const [folder] = relative(source, stage).split(sep);
  if (folder === "dist" || folder === "assets") {
    throw Error(`Cannot build plugin output inside ${folder}`);
  }
  const m = await compile(dir);
  const names = await packageNames(dir, m);
  const files = readPackage(dir, names);
  if (!isDeepStrictEqual(JSON.parse(files.get("affine-plugin.json")), m)) {
    throw Error("Manifest changed during compilation");
  }
  // DOS timestamps in ZIPs use local time. Use the same calendar date in
  // every timezone and a fixed entry order so identical builds hash equally.
  const bytes = zipSync(Object.fromEntries(files), {
    mtime: new Date(2000, 0, 1),
  });
  if (bytes.length > limits.package) {
    throw Error("Plugin ZIP too large");
  }
  const sha = (b) => createHash("sha256").update(b).digest("hex");
  const entry = {
    id: m.id,
    version: m.version,
    sha256: sha(files.get(m.main)),
    zipSha256: sha(bytes),
    files: Object.fromEntries(
      names.map((name) => [name, sha(files.get(name))]),
    ),
  };
  // Validate before replacing the previous build. Publish the exact bytes
  // used for the archive and its hashes, even if a source changes meanwhile.
  encodeCatalog([entry]);
  const target = join(out, m.id);
  await mkdir(target);
  for (const [name, body] of files) {
    const file = join(target, name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body, { flag: "wx" });
  }
  await writeFile(join(out, m.id + ".zip"), bytes, { flag: "wx" });
  return entry;
}

export async function packagePlugin(dir, out) {
  const [entry] = await publish(out, "pack", async (stage) => [
    await writePackage(dir, stage),
  ]);
  return entry;
}

async function notices(dir, libraries) {
  const sections = [];
  for (const [name, license] of libraries) {
    const root = join("node_modules", name);
    const metadata = JSON.parse(await readFile(join(root, "package.json")));
    sections.push(`${name} ${metadata.version} (${metadata.license ?? "MIT"})`);
    if (license) {
      sections.push(await readFile(join(root, license), "utf8"));
    }
  }
  await writeFile(join(dir, "THIRD-PARTY.txt"), sections.join("\n\n") + "\n");
}

export function buildCatalog(out, populate) {
  return publish(out, "all", populate);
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
  const files = readPackage(dir, await collectFiles(dir, [""]));
  const manifest = files.get("affine-plugin.json");
  if (!manifest || JSON.parse(manifest).id !== id) {
    throw Error(`Plugin output collision: ${dir}`);
  }
  verifyArchive(id, readBounded(zip, limits.package), files);
  return true;
}

// A standalone pack has no index. Only a full build may retire indexed IDs.
async function preparePublication(out, stage, mode, populate) {
  const index = join(out, "index.json");
  const revision = join(out, "revision.json");
  const development = await exists(revision);
  const indexed = await exists(index);
  if (
    (mode === "all" && development) ||
    (mode === "dev" && indexed !== development)
  ) {
    throw Error("Use a separate development catalog directory");
  }
  const previous = indexed ? JSON.parse(readBounded(index, limits.index)) : [];
  const old = packagePaths(previous);
  const entries = await populate(stage);
  const next = packagePaths(entries);
  const replace = new Set();
  if (mode === "pack") {
    for (const name of next) {
      if (old.has(name)) {
        throw Error(
          `Cannot overwrite indexed plugin ${name}; rebuild the catalog`,
        );
      }
    }
  } else {
    await writeFile(join(stage, "index.json"), encodeCatalog(entries, true));
  }
  if (mode === "dev") {
    if (
      indexed &&
      (previous.length !== 1 ||
        previous[0].id !== entries[0].id ||
        !Number.isSafeInteger(JSON.parse(readBounded(revision, 1024)).time))
    ) {
      throw Error("Use a separate development catalog directory");
    }
    await writeFile(
      join(stage, "revision.json"),
      JSON.stringify({ time: Date.now() }),
    );
    for (const name of ["index.json", "revision.json"]) {
      next.add(name);
      if (indexed) {
        replace.add(name);
      }
    }
  }
  const owned = mode === "all" ? [...previous, ...entries] : entries;
  for (const id of new Set(owned.map((entry) => entry.id))) {
    if (await checkDestination(out, id)) {
      replace.add(id);
      replace.add(id + ".zip");
    }
  }
  return {
    result: entries,
    next,
    replace,
    commit: mode === "all" ? "index.json" : undefined,
  };
}

function publish(out, mode, populate) {
  return publishOutput(out, (stage) =>
    preparePublication(out, stage, mode, populate),
  );
}

async function buildPlugins(out) {
  const root = resolve("plugins");
  const plugins = [];
  const entries = await readdir(root, { withFileTypes: true });
  for (const f of entries.sort((a, b) =>
    a.name < b.name ? -1 : a.name === b.name ? 0 : 1,
  )) {
    if (!f.isDirectory()) {
      continue;
    }
    const dir = join(root, f.name);
    if (f.name === "flashcards") {
      await notices(dir, [["ts-fsrs", "LICENSE"]]);
    }
    const result = await writePackage(dir, out);
    plugins.push(result);
    console.log(result.id);
  }
  return plugins;
}
if (
  process.argv[1] &&
  pathToFileURL(await realpath(process.argv[1])).href === import.meta.url
) {
  const [mode = "build", folder = "."] = process.argv.slice(2);
  if (mode === "all") {
    await buildCatalog(resolve("catalog"), buildPlugins);
  } else if (mode === "pack") {
    console.log(await packagePlugin(resolve(folder), resolve("catalog")));
  } else {
    if (mode === "dev") {
      const out = resolve(process.env.AFFINE_PLUGIN_OUTPUT ?? "catalog");
      const rebuild = async () => {
        const [entry] = await publish(out, "dev", async (stage) => [
          await writePackage(resolve(folder), stage),
        ]);
        console.log("Rebuilt", entry.id, "in", out);
      };
      let timer;
      let queue = Promise.resolve();
      watch(resolve(folder), { recursive: true }, (_, file) => {
        if (
          !file ||
          /^(dist|catalog|node_modules|\.git)(?:[\\/]|$)/.test(file) ||
          resolve(folder, file).startsWith(out + sep)
        ) {
          return;
        }
        clearTimeout(timer);
        timer = setTimeout(() => {
          queue = queue.then(rebuild).catch(console.error);
        }, 120);
      });
      queue = queue.then(rebuild);
      await queue;
    } else if (mode === "build") {
      await compile(folder);
    } else {
      throw Error("Expected build, dev, pack or all");
    }
  }
}
