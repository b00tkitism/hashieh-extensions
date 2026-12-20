#!/usr/bin/env node
import { build } from "esbuild";
import { zipSync } from "fflate";
import { createHash } from "node:crypto";
import {
  readFile,
  writeFile,
  mkdir,
  readdir,
  cp,
  rm,
  access,
  realpath,
} from "node:fs/promises";
import { watch } from "node:fs";
import { resolve, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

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
const exists = (file) =>
  access(file).then(
    () => true,
    () => false,
  );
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
            )
              throw Error(`Host modules require a renderer: ${path}`);
            return;
          }
          if (!shared.has(path)) throw Error(`Unlisted shared module: ${path}`);
          if (tier === "stable" && /^@(?:blocksuite|toeverything)\//.test(path))
            throw Error(`Internals tier required: ${path}`);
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
  if (result.emitSkipped) throw Error("Could not generate Node declarations");
  await writeFile(
    join(dir, "dist/rpc.d.ts"),
    `export type RPC = import('@affine-ext/api').NodeAPI<typeof import('./node.js')>;\n`,
  );
}
export async function compile(dir) {
  dir = resolve(dir);
  const m = JSON.parse(await readFile(join(dir, "affine-plugin.json"), "utf8"));
  if (
    !/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/.test(m.id) ||
    m.main !== "dist/renderer.js" ||
    !["stable", "internals"].includes(m.tier) ||
    (m.node && m.node !== "dist/node.js")
  )
    throw Error("Invalid manifest");
  const checkIcon = (value) => {
    if (
      value !== undefined &&
      (typeof value !== "string" ||
        value.length > 2048 ||
        !/^[Mm][MmLlHhVvCcSsQqTtAaZz\d.,\s+-]*$/.test(value))
    )
      throw Error("Expected SVG path data");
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
    )
      throw Error(`Missing or duplicate command: ${command.id}`);
    commands.add(command.id);
    if (command.editor === undefined) continue;
    if (!command.editor || typeof command.editor !== "object")
      throw Error(`Invalid editor context: ${command.id}`);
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
    )
      throw Error(`Invalid editor context: ${command.id}`);
    if (
      !Array.isArray(surfaces) ||
      !surfaces.length ||
      surfaces.some(
        (s) => !["toolbar", "more", "slash", "mobile"].includes(s),
      ) ||
      new Set(surfaces).size !== surfaces.length ||
      (surfaces.includes("toolbar") && surfaces.includes("more"))
    )
      throw Error(`Invalid editor surfaces: ${command.id}`);
    if (write && !m.capabilities?.includes("workspace.write"))
      throw Error(`${command.id} requires workspace.write`);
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
    let file = join(dir, name + ".ts");
    if (name === "renderer" && !(await exists(file))) file += "x";
    if (
      (name === "worker" && !(await exists(file))) ||
      (name === "node" && !m.node)
    )
      continue;
    const node = name === "node";
    await build({
      ...opts,
      entryPoints: [file],
      outfile: join(dir, "dist", name + ".js"),
      platform: node ? "node" : "browser",
      plugins: [rewrite(m.tier, name === "renderer")],
    });
    if (node) await nodeTypes(file, dir);
  }
  if (await exists(join(dir, "style.css")))
    await cp(join(dir, "style.css"), join(dir, "dist/style.css"));
  return m;
}
export async function packagePlugin(dir, out) {
  const m = await compile(dir),
    target = join(out, m.id);
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  const files = Object.create(null);
  for (const root of [
    "affine-plugin.json",
    "dist",
    "assets",
    "THIRD-PARTY.txt",
    m.contributes?.settings?.$ref,
  ].filter(Boolean)) {
    if (!/^(?:\.\/)?(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/.test(root))
      throw Error("Invalid package path");
    if (!(await exists(join(dir, root)))) {
      if (root === "assets" || root === "THIRD-PARTY.txt") continue;
      throw Error("Missing package file: " + root);
    }
    await cp(join(dir, root), join(target, root), { recursive: true });
  }
  for (const f of await readdir(target, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (f.isSymbolicLink()) throw Error("Unsupported asset link");
    if (!f.isFile()) continue;
    const file = join(f.parentPath, f.name);
    files[relative(target, file).replaceAll("\\", "/")] = await readFile(file);
  }
  // DOS timestamps in ZIPs use local time. Use the same calendar date in
  // every timezone and a fixed entry order so identical builds hash equally.
  const names = Object.keys(files).sort();
  const bytes = zipSync(
    Object.fromEntries(names.map((name) => [name, files[name]])),
    {
      mtime: new Date(2000, 0, 1),
    },
  );
  await writeFile(join(out, m.id + ".zip"), bytes);
  const sha = (b) => createHash("sha256").update(b).digest("hex");
  return {
    id: m.id,
    version: m.version,
    sha256: sha(files[m.main]),
    zipSha256: sha(bytes),
    files: Object.fromEntries(names.map((name) => [name, sha(files[name])])),
  };
}
async function notices(dir, libraries) {
  const sections = [];
  for (const [name, license] of libraries) {
    const root = join("node_modules", name);
    const metadata = JSON.parse(await readFile(join(root, "package.json")));
    sections.push(`${name} ${metadata.version} (${metadata.license ?? "MIT"})`);
    if (license) sections.push(await readFile(join(root, license), "utf8"));
  }
  await writeFile(join(dir, "THIRD-PARTY.txt"), sections.join("\n\n") + "\n");
}
async function all() {
  const root = resolve("plugins"),
    out = resolve("catalog");
  const plugins = [];
  const entries = await readdir(root, { withFileTypes: true });
  for (const f of entries.sort((a, b) =>
    a.name < b.name ? -1 : a.name === b.name ? 0 : 1,
  )) {
    if (!f.isDirectory()) continue;
    const dir = join(root, f.name);
    if (f.name === "flashcards") await notices(dir, [["ts-fsrs", "LICENSE"]]);
    if (f.name === "block-index") {
      await notices(dir, [["@journeyapps/wa-sqlite", "LICENSE"]]);
      await mkdir(join(dir, "assets"), { recursive: true });
      await cp(
        "node_modules/@journeyapps/wa-sqlite/dist/wa-sqlite.wasm",
        join(dir, "assets/wa-sqlite.wasm"),
      );
    }
    const result = await packagePlugin(dir, out);
    if (plugins.some((p) => p.id === result.id))
      throw Error(`Duplicate plugin ${result.id}`);
    plugins.push(result);
    console.log(result.id);
  }
  const index = join(out, "index.json");
  // Only prune artifacts previously owned by this generated catalog.
  const previous = (await exists(index))
    ? JSON.parse(await readFile(index, "utf8"))
    : [];
  for (const { id } of previous) {
    if (
      !/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/.test(id) ||
      plugins.some((p) => p.id === id)
    )
      continue;
    await rm(join(out, id), { recursive: true, force: true });
    await rm(join(out, id + ".zip"), { force: true });
  }
  await writeFile(index, JSON.stringify(plugins, null, 2) + "\n");
}
if (
  process.argv[1] &&
  pathToFileURL(await realpath(process.argv[1])).href === import.meta.url
) {
  const [mode = "build", folder = "."] = process.argv.slice(2);
  if (mode === "all") await all();
  else if (mode === "pack")
    console.log(await packagePlugin(resolve(folder), resolve("catalog")));
  else {
    if (mode === "dev") {
      const out = resolve(process.env.AFFINE_PLUGIN_OUTPUT ?? "catalog");
      const rebuild = async () => {
        const entry = await packagePlugin(resolve(folder), out);
        await writeFile(join(out, "index.json"), JSON.stringify([entry]));
        await writeFile(
          join(out, "revision.json"),
          JSON.stringify({ time: Date.now() }),
        );
        console.log("Rebuilt", entry.id, "in", out);
      };
      let timer;
      let queue = Promise.resolve();
      watch(resolve(folder), { recursive: true }, (_, file) => {
        if (
          !file ||
          /^(dist|catalog|node_modules|\.git)(?:[\\/]|$)/.test(file) ||
          resolve(folder, file).startsWith(out)
        )
          return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          queue = queue.then(rebuild).catch(console.error);
        }, 120);
      });
      queue = queue.then(rebuild);
      await queue;
    } else if (mode === "build") await compile(folder);
    else throw Error("Expected build, dev, pack or all");
  }
}
