#!/usr/bin/env node
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { parseArgs } from "node:util";
import { sdkVersion } from "./manifest.mjs";
import { run } from "./run.mjs";

const templates = new URL("./templates/", import.meta.url);

const usage = `Usage: create-hashieh-plugin <org.example.name> [folder] [--template <name>]

Create a plugin with a test. The folder defaults to the ID and must not exist
yet. Templates:
  command    A command in the editor menus (the default)
  react      A sidebar panel made with React
  lit        A sidebar panel made with Lit
  block      A new kind of block, with a slash command that adds it
  inline     A token inside a line, shown as a chip
  view       A page of its own with an address
  ai         An AI answer in a panel with Stop, and a tool for chat
  internals  AFFiNE's own services, for one AFFiNE version`;

await run("create-hashieh-plugin", usage, async () => {
  const { validId } = await import("./manifest.mjs");
  return async (args) => {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: { template: { type: "string", default: "command" } },
    });
    const [id, folder = id, ...rest] = positionals;
    if (!validId(id) || rest.length) {
      throw Error(`Expected a plugin ID such as org.example.name\n\n${usage}`);
    }
    const names = await readdir(templates);
    if (!names.includes(values.template)) {
      throw Error(
        `Unknown template ${values.template}. Choose one of: ${names.sort().join(", ")}`,
      );
    }
    return create(id, folder, values.template);
  };
});

async function create(id, folder, name) {
  const source = new URL(`${name}/`, templates);
  const read = async (file) =>
    (await readFile(new URL(file, source), "utf8")).replaceAll("__ID__", id);
  const template = JSON.parse(await read("template.json"));
  const dir = resolve(folder);
  await mkdir(dir);
  const write = (file, value) =>
    writeFile(
      join(dir, file),
      typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n",
      { flag: "wx" },
    );
  const dependencies = {
    "@hashieh-ext/api": sdkVersion,
    "@hashieh-ext/test-kit": sdkVersion,
    "@types/node": "^22.18.0",
    "create-hashieh-plugin": sdkVersion,
    "happy-dom": "^21.0.0",
    typescript: "^5.9.3",
    ...template.devDependencies,
  };
  await write("package.json", {
    name: id,
    version: "1.0.0",
    private: true,
    type: "module",
    scripts: {
      build: "hashieh-plugin build",
      dev: "hashieh-plugin dev",
      doctor: "hashieh-plugin doctor",
      typecheck: "tsc && tsc -p tsconfig.test.json",
      test: "hashieh-plugin build && node --test",
      pack: "hashieh-plugin pack",
      release: "hashieh-plugin catalog --out release",
    },
    devDependencies: Object.fromEntries(
      Object.entries(dependencies).sort(([a], [b]) => (a < b ? -1 : 1)),
    ),
  });
  await write(
    ".gitignore",
    [
      "node_modules/",
      "dist/",
      "catalog/",
      "release/",
      ".hashieh-dev/",
      ".dist-lock/",
      ".build-lock/",
      "",
    ].join("\n"),
  );
  await write("tsconfig.json", {
    compilerOptions: {
      target: "ES2023",
      module: "ESNext",
      moduleResolution: "bundler",
      strict: true,
      noEmit: true,
      jsx: "react-jsx",
      // The plugin runs in the app, not in Node.
      types: [],
      ...template.tsconfig,
    },
    include: ["*.ts", "*.tsx"],
    exclude: ["*.test.ts"],
  });
  await write("tsconfig.test.json", {
    extends: "./tsconfig.json",
    compilerOptions: { types: ["node"] },
    include: ["*.test.ts"],
    exclude: [],
  });
  const { tier = "stable", ...manifest } = template.manifest;
  await write("affine-plugin.json", {
    $schema: "./node_modules/@hashieh-ext/api/affine-plugin.schema.json",
    id,
    name: id,
    version: "1.0.0",
    sdkVersion,
    tier,
    platforms: ["web", "desktop", "mobile"],
    main: "dist/renderer.js",
    ...manifest,
  });
  for (const file of await readdir(source)) {
    if (file !== "template.json") {
      await write(file, await read(file));
    }
  }
  console.log(`Created ${dir}`);
}
