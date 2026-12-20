import { readFile, readdir, writeFile, mkdir, copyFile } from "node:fs/promises";
import { resolve, join, relative, dirname, sep } from "node:path";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { shared } from "../packages/cli/build.mjs";
import { limits } from "../packages/cli/catalog.mjs";
import { publishOutput } from "../packages/cli/output.mjs";
const affine = resolve(process.argv.slice(2).find((arg) => arg !== "--bump") ?? "../affine");
const pkg = JSON.parse(await readFile(join(affine, "packages/frontend/core/package.json")));
const host = join(affine, "packages/frontend/plugin-host/src");
const limitsFile = join(host, "limits.ts");
// Older host revisions predate the shared limits module.
if (existsSync(limitsFile)) {
  const { limits: client } = await import(pathToFileURL(limitsFile).href);
  for (const key of Object.keys({ ...client, ...limits })) {
    if (client[key] !== limits[key]) {
      throw Error(`Catalog limit mismatch: ${key} (host ${client[key]}, SDK ${limits[key]})`);
    }
  }
  console.log("Catalog limits match the host");
}
const table = await readFile(join(host, "shared.ts"), "utf8");
const listed = new Set([...table.matchAll(/\bfrom ['"]([^'"]+)['"]/g)].map((m) => m[1]));
for (const spec of [...listed, ...shared]) {
  if (!listed.has(spec) || !shared.has(spec)) {
    throw Error(`Shared module mismatch: ${spec}`);
  }
}
const generated = resolve("packages/internals/generated");
await mkdir(generated, { recursive: true });
const declarations = [...listed].map((name) => `  '${name}': typeof import('${name}');`).join("\n");
const modules = `// AFFiNE ${pkg.version}\nexport interface SharedModules {\n${declarations}\n}\n`;
const options = {
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  target: ts.ScriptTarget.ESNext,
  noEmit: true,
  types: ["node"],
  skipLibCheck: true,
  strict: true,
  jsx: ts.JsxEmit.ReactJSX,
};
const compiler = ts.createCompilerHost(options);
// Check the proposed module table in memory without the published aliases.
// A diagnostic must leave the last working declarations in place.
const proposed = new Map([
  [join(generated, "modules.d.ts"), modules],
  [join(generated, "aliases.d.ts"), ""],
]);
const read = compiler.readFile;
const exists = compiler.fileExists;
compiler.readFile = (file) => proposed.get(resolve(file)) ?? read(file);
compiler.fileExists = (file) => proposed.has(resolve(file)) || exists(file);
const paths = [
  join(generated, "modules.d.ts"),
  join(affine, "blocksuite/framework/global/dist/types/virtual-keyboard.d.ts"),
];
const manifests = [];
for (const plugin of await readdir("plugins")) {
  const file = resolve("plugins", plugin, "affine-plugin.json");
  const m = JSON.parse(await readFile(file));
  if (m.tier !== "internals") {
    continue;
  }
  manifests.push([file, m]);
  paths.push(resolve("plugins", plugin, "renderer.ts"));
}
const cache = ts.createModuleResolutionCache(process.cwd(), (x) => x, options);
compiler.resolveModuleNames = (names, importer) =>
  names.map((name) => {
    const from = listed.has(name) ? join(host, "shared.ts") : importer;
    const resolved = ts.resolveModuleName(name, from, options, compiler, cache).resolvedModule;
    if (!resolved) {
      return undefined;
    }
    const path = resolved.resolvedFileName;
    if (path.startsWith(affine + "/") && path.includes("/src/") && !path.endsWith(".d.ts")) {
      const built = path.replace("/src/", "/dist/").replace(/\.tsx?$/, ".d.ts");
      if (existsSync(built)) {
        return { ...resolved, resolvedFileName: built, extension: ts.Extension.Dts };
      }
    }
    return resolved;
  });
const program = ts.createProgram(paths, options, compiler);
const diagnostics = ts.getPreEmitDiagnostics(program);
if (diagnostics.length) {
  console.error(ts.formatDiagnostics(diagnostics.slice(0, 20), compiler));
  throw Error(`${diagnostics.length} diagnostics against AFFiNE ${pkg.version}`);
}
for (const spec of listed) {
  if (!compiler.resolveModuleNames([spec], paths[0])[0]) {
    throw Error(`Missing shared module: ${spec}`);
  }
}
const own = (file) =>
  file.startsWith(affine + sep) &&
  !file.includes(`${sep}node_modules${sep}`) &&
  !file.startsWith(process.cwd() + sep);
const upstream = program.getSourceFiles().filter((s) => own(s.fileName));
const external = new Set();
const output = (file) =>
  relative(affine, file)
    .replaceAll(sep, "/")
    .replace("/dist/", "/")
    .replace(/\.d\.ts$/, "");
const local = "@affine-ext/internals/generated/upstream/";
const contents = [];
for (const src of upstream) {
  if (!src.isDeclarationFile) {
    throw Error(`Missing declaration for ${src.fileName}. Run yarn typecheck in the fork.`);
  }
  let text = src.text;
  // The source suppresses a TypeScript variance error on this alias. tsc
  // strips the comment from the emitted declaration. Infer variance instead.
  text = text.replace(
    "InlineMarkdownMatchAction<in AffineTextAttributes",
    "InlineMarkdownMatchAction<   AffineTextAttributes",
  );
  for (const entry of [...src.imports].sort((a, b) => b.end - a.end)) {
    const name = entry.text;
    const resolved = compiler.resolveModuleNames([name], src.fileName)[0]?.resolvedFileName;
    if (!resolved) {
      throw Error(`Unresolved upstream import ${name} in ${src.fileName}`);
    }
    if (!own(resolved)) {
      external.add(
        name
          .split("/")
          .slice(0, name.startsWith("@") ? 2 : 1)
          .join("/"),
      );
      continue;
    }
    const ref = local + output(resolved);
    text = text.slice(0, entry.getStart(src)) + JSON.stringify(ref) + text.slice(entry.end);
  }
  contents.push([
    join("upstream", output(src.fileName) + ".d.ts"),
    text
      .replace(/\/\/# sourceMappingURL=.*/g, "")
      .replace(/[ \t]+$/gm, "")
      .trimEnd() + "\n",
  ]);
}
const aliases = [
  `/// <reference path="./upstream/blocksuite/framework/global/types/virtual-keyboard.d.ts" />`,
];
for (const spec of listed) {
  const file = compiler.resolveModuleNames([spec], paths[0])[0].resolvedFileName;
  if (own(file)) {
    aliases.push(`declare module '${spec}' { export * from '${local + output(file)}'; }`);
  }
}
await publishOutput(generated, async (stage) => {
  for (const [name, text] of contents) {
    const file = join(stage, name);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  }
  await copyFile(join(affine, "LICENSE"), join(stage, "LICENSE"));
  await writeFile(join(stage, "modules.d.ts"), modules);
  await writeFile(join(stage, "aliases.d.ts"), aliases.join("\n") + "\n");
  const next = ["upstream", "LICENSE", "modules.d.ts", "aliases.d.ts"];
  return { next, replace: next.filter((name) => existsSync(join(generated, name))) };
});
console.log(
  `Exported ${upstream.length} declarations; dependencies:`,
  [...external].sort().join(", "),
);
if (process.argv.includes("--bump")) {
  for (const [file, m] of manifests) {
    // The catalog hashes the original file bytes, including whitespace.
    if (m.engines.affine === `~${pkg.version}`) {
      continue;
    }
    m.engines.affine = `~${pkg.version}`;
    await writeFile(file, JSON.stringify(m, null, 2) + "\n");
  }
  const manifest = "packages/internals/package.json";
  const m = JSON.parse(await readFile(manifest));
  if (m.version !== pkg.version) {
    await writeFile(manifest, JSON.stringify({ ...m, version: pkg.version }, null, 2) + "\n");
  }
}
console.log(
  `AFFiNE ${pkg.version}: checked ${listed.size} shared entry points and ${manifests.length} internals plugins`,
);
