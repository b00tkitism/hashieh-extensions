#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
const [id, folder = id] = process.argv.slice(2);
if (!id || !/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/.test(id))
  throw Error("Usage: create-affine-plugin org.example.name [folder]");
const dir = resolve(folder);
await mkdir(dir);
const write = (file, value) =>
  writeFile(
    join(dir, file),
    typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n",
    { flag: "wx" },
  );
await write("package.json", {
  name: id,
  version: "1.0.0",
  private: true,
  type: "module",
  scripts: {
    build: "affine-plugin build",
    dev: "affine-plugin dev",
    typecheck: "tsc",
    pack: "affine-plugin pack",
  },
  devDependencies: {
    "@affine-ext/api": "^1.2.0",
    "create-affine-plugin": "^1.2.0",
    typescript: "^5.9.3",
  },
});
await write("tsconfig.json", {
  compilerOptions: {
    target: "ES2023",
    module: "ESNext",
    moduleResolution: "bundler",
    strict: true,
    noEmit: true,
    jsx: "react-jsx",
  },
  include: ["*.ts", "*.tsx"],
});
await write("affine-plugin.json", {
  id,
  name: id,
  version: "1.0.0",
  apiVersion: "^1.2.0",
  tier: "stable",
  platforms: ["web", "desktop", "mobile"],
  main: "dist/renderer.js",
  activation: ["onCommand:" + id + ".hello"],
  contributes: {
    commands: [
      {
        id: id + ".hello",
        title: "Hello from " + id,
        editor: { surfaces: ["slash", "more", "mobile"], aliases: ["hello"] },
      },
    ],
  },
});
await write(
  "renderer.ts",
  `import type {PluginContext} from '@affine-ext/api';\nexport function activate(ctx:PluginContext){\n  ctx.commands.register('${id}.hello',()=>ctx.ui.notify('Hello from ${id}'));\n}\n`,
);
console.log(`Created ${dir}`);
