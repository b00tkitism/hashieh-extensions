import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { resolve, join, relative, dirname, sep } from "node:path";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { limits } from "../packages/cli/catalog.mjs";
import {
  diagnose,
  inspectSource,
  sdkVersion,
} from "../packages/cli/doctor.mjs";
import { publishOutput } from "../packages/cli/output.mjs";
import {
  checkHostModules,
  installedVersion,
  packageOf,
} from "../packages/cli/shared-modules.mjs";
import { unknownShortcuts } from "./affine-shortcuts.mjs";
const args = process.argv.slice(2);
const bump = args.includes("--bump");
const write = bump || args.includes("--write");
if (
  args.some(
    (arg) => arg.startsWith("-") && !["--write", "--bump"].includes(arg),
  )
) {
  throw Error("Expected an AFFiNE path and optionally --write or --bump");
}
const affine = resolve(args.find((arg) => !arg.startsWith("-")) ?? "../affine");
const pkg = JSON.parse(
  await readFile(join(affine, "packages/frontend/core/package.json")),
);
const host = join(affine, "packages/frontend/plugin-host/src");
const limitsFile = join(host, "limits.ts");
{
  const { limits: client } = await import(pathToFileURL(limitsFile).href);
  for (const key of Object.keys({ ...client, ...limits })) {
    if (client[key] !== limits[key]) {
      throw Error(
        `Catalog limit mismatch: ${key} (host ${client[key]}, SDK ${limits[key]})`,
      );
    }
  }
  console.log("Catalog limits match the host");
}
// TypeScript compares this table with the modules in shared.ts.
const { moduleVersions } = await import(
  pathToFileURL(join(host, "module-versions.ts")).href
);
const versions = moduleVersions(pkg.version);
const listed = new Set(Object.keys(versions));
const mismatches = checkHostModules(versions);
for (const [spec, version] of Object.entries(versions)) {
  const actual = installedVersion(packageOf(spec), host);
  // AFFiNE's own packages are linked, and follow its version.
  if (actual && actual !== version) {
    mismatches.push(
      `The fork installs ${spec} ${actual}, but module-versions.ts says ${version}`,
    );
  }
}
if (mismatches.length) {
  throw Error(mismatches.join("\n"));
}
console.log("Shared module versions match the SDK");
const shortcuts = await unknownShortcuts(affine);
if (shortcuts.length) {
  console.warn(
    `New shortcuts in AFFiNE. Add them to packages/cli/shortcuts.mjs, and see whether a plugin uses one:\n${shortcuts.join("\n")}`,
  );
}
const generated = resolve("packages/internals/generated");
const declarations = [...listed]
  .map((name) => `  '${name}': typeof import('${name}');`)
  .join("\n");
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
const sources = [];
for (const root of ["plugins", "addons"]) {
  if (!existsSync(root)) {
    continue;
  }
  for (const plugin of await readdir(root, { withFileTypes: true })) {
    if (!plugin.isDirectory()) {
      continue;
    }
    const dir = resolve(root, plugin.name);
    const source = inspectSource(dir);
    sources.push(source);
    for (const name of await readdir(dir)) {
      if (/\.tsx?$/.test(name)) {
        paths.push(join(dir, name));
      }
    }
  }
}
const versionFile = join(host, "sdk-version.ts");
if (!existsSync(versionFile)) {
  throw Error(`Missing plugin SDK contract: ${versionFile}`);
}
const { sdkVersion: provided } = await import(pathToFileURL(versionFile).href);
if (provided !== sdkVersion) {
  throw Error(`Plugin SDK mismatch: host ${provided}, CLI ${sdkVersion}`);
}
const manifests = sources.filter(
  ({ manifest }) => manifest.tier === "internals",
);
const candidates = sources.map(({ manifest }) =>
  bump && manifest.tier === "internals"
    ? { ...manifest, engines: { affine: `~${pkg.version}` } }
    : manifest,
);
const { report, warnings, errors } = diagnose(candidates, {
  affine: pkg.version,
});
for (const line of report) {
  console.log(line);
}
for (const line of warnings) {
  console.warn(line);
}
if (errors.length) {
  throw Error(errors.join("\n"));
}
const cache = ts.createModuleResolutionCache(process.cwd(), (x) => x, options);
compiler.resolveModuleNames = (names, importer) =>
  names.map((name) => {
    const from =
      listed.has(name) &&
      (importer === paths[0] ||
        (importer.startsWith(affine + sep) &&
          !importer.startsWith(process.cwd() + sep)))
        ? join(host, "shared.ts")
        : importer;
    const resolved = ts.resolveModuleName(
      name,
      from,
      options,
      compiler,
      cache,
    ).resolvedModule;
    if (!resolved) {
      return undefined;
    }
    const path = resolved.resolvedFileName;
    if (
      path.startsWith(affine + "/") &&
      path.includes("/src/") &&
      !path.endsWith(".d.ts")
    ) {
      const built = path.replace("/src/", "/dist/").replace(/\.tsx?$/, ".d.ts");
      if (existsSync(built)) {
        return {
          ...resolved,
          resolvedFileName: built,
          extension: ts.Extension.Dts,
        };
      }
    }
    return resolved;
  });
const program = ts.createProgram(paths, options, compiler);
const diagnostics = ts.getPreEmitDiagnostics(program);
if (diagnostics.length) {
  console.error(ts.formatDiagnostics(diagnostics.slice(0, 20), compiler));
  throw Error(
    `${diagnostics.length} diagnostics against AFFiNE ${pkg.version}`,
  );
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
const local = "@hashieh-ext/internals/generated/upstream/";
const contents = [];
for (const src of upstream) {
  if (!src.isDeclarationFile) {
    throw Error(
      `Missing declaration for ${src.fileName}. Run yarn typecheck in the fork.`,
    );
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
    const resolved = compiler.resolveModuleNames([name], src.fileName)[0]
      ?.resolvedFileName;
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
    text =
      text.slice(0, entry.getStart(src)) +
      JSON.stringify(ref) +
      text.slice(entry.end);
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
  const file = compiler.resolveModuleNames([spec], paths[0])[0]
    .resolvedFileName;
  if (own(file)) {
    aliases.push(
      `declare module '${spec}' { export * from '${local + output(file)}'; }`,
    );
  }
}
contents.push(
  ["LICENSE", await readFile(join(affine, "LICENSE"), "utf8")],
  ["modules.d.ts", modules],
  ["aliases.d.ts", aliases.join("\n") + "\n"],
);
if (!write) {
  const expected = new Map(contents);
  const existing = existsSync(generated)
    ? await readdir(generated, { recursive: true, withFileTypes: true })
    : [];
  const drift = [];
  for (const entry of existing) {
    if (entry.isDirectory()) {
      continue;
    }
    const path = join(entry.parentPath, entry.name);
    const name = relative(generated, path);
    if (
      !entry.isFile() ||
      !expected.has(name) ||
      (await readFile(path, "utf8")) !== expected.get(name)
    ) {
      drift.push(name);
    }
    expected.delete(name);
  }
  drift.push(...expected.keys());
  if (drift.length) {
    throw Error(
      `${drift.length} generated files differ: ${drift.slice(0, 5).join(", ")}. Review the fork, then use --write to regenerate.`,
    );
  }
} else {
  await mkdir(generated, { recursive: true });
  await publishOutput(generated, async (stage) => {
    for (const [name, text] of contents) {
      const file = join(stage, name);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, text);
    }
    const next = ["upstream", "LICENSE", "modules.d.ts", "aliases.d.ts"];
    return {
      next,
      replace: next.filter((name) => existsSync(join(generated, name))),
    };
  });
}
console.log(
  `${write ? "Exported" : "Verified"} ${upstream.length} declarations; dependencies:`,
  [...external].sort().join(", "),
);
if (bump) {
  for (const { file, manifest: m } of manifests) {
    // The catalog hashes the original file bytes, including whitespace.
    if (m.engines.affine === `~${pkg.version}`) {
      continue;
    }
    m.engines.affine = `~${pkg.version}`;
    await writeFile(file, JSON.stringify(m, null, 2) + "\n");
  }
  const manifest = "packages/internals/package.json";
  const m = JSON.parse(await readFile(manifest));
  const version = `${pkg.version}-sdk.${sdkVersion}`;
  if (m.version !== version) {
    await writeFile(
      manifest,
      JSON.stringify({ ...m, version }, null, 2) + "\n",
    );
  }
  const starter = "packages/cli/templates/internals/template.json";
  const template = JSON.parse(await readFile(starter));
  const engine = `~${pkg.version}`;
  if (
    template.devDependencies[m.name] !== version ||
    template.manifest.engines.affine !== engine
  ) {
    template.devDependencies[m.name] = version;
    template.manifest.engines.affine = engine;
    await writeFile(starter, JSON.stringify(template, null, 2) + "\n");
  }
}
console.log(
  `AFFiNE ${pkg.version}: checked ${listed.size} shared entry points and ${sources.length} plugins (${manifests.length} internals)`,
);
