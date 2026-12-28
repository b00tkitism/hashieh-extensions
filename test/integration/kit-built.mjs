// A plugin as it ships: built by the command line, run by the kit, with the
// shared modules and packaged files of the host.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const sdk = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const cli = join(sdk, "packages/cli/bin.mjs");

const manifest = {
  id: "org.example.built",
  name: "%name%",
  version: "1.0.0",
  sdkVersion: "1.0.0",
  tier: "stable",
  main: "dist/renderer.js",
  platforms: ["web"],
  capabilities: ["workspace.write"],
  locales: { en: "locales/en.json" },
  contributes: { settings: { $ref: "settings.schema.json" } },
};

const files = {
  "affine-plugin.json": JSON.stringify(manifest),
  "settings.schema.json": JSON.stringify({
    type: "object",
    properties: { greeting: { type: "string", default: "Good day" } },
  }),
  "locales/en.json": JSON.stringify({ name: "Built" }),
  "assets/hello.txt": "Hello from a file",
  "renderer.ts": `
import { PluginError } from "@hashieh-ext/api";
import { html, LitElement } from "lit";
import * as Y from "yjs";

export function activate(ctx) {
  return {
    PluginError,
    Y,
    html,
    LitElement,
    greeting: () => ctx.settings.get("greeting"),
    url: (file) => ctx.assetUrl(file),
    count: () => {
      const doc = new Y.Doc();
      doc.getArray("items").push([1, 2]);
      return doc.getArray("items").length;
    },
  };
}
`,
};

async function build(t, changes = {}) {
  const directory = await mkdtemp(join(tmpdir(), "kit-built-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const [file, contents] of Object.entries({ ...files, ...changes })) {
    await mkdir(dirname(join(directory, file)), { recursive: true });
    await writeFile(join(directory, file), contents);
  }
  // Its dependencies, as after `npm install`.
  await symlink(join(sdk, "node_modules"), join(directory, "node_modules"));
  execFileSync(process.execPath, [cli, "build", directory], { stdio: "pipe" });
  return directory;
}

async function editor(t) {
  const lab = await createWorkspace({
    checkout,
    paragraphs: { first: "Hello" },
  });
  t.after(() => lab.dispose());
  return { lab, a: await lab.editor("A") };
}

test("a built plugin uses the host's yjs and lit", async (t) => {
  const release = await releaseFromDirectory(await build(t));
  const { lab, a } = await editor(t);
  await a.install(release);
  assert.equal(a.exports.count(), 2);
  assert.equal(a.exports.Y.Doc, lab.modules.yjs.Doc);
  assert.equal(a.exports.html, lab.modules.lit.html);
  assert.equal(a.exports.LitElement, lab.modules.lit.LitElement);
  assert.equal(a.plugin(manifest.id).manifest.name, "Built");
  assert.throws(
    () => a.exports.url("assets/none.txt"),
    (error) => error instanceof a.exports.PluginError,
  );
});

test("settings have the defaults and assets the files of the package", async (t) => {
  const release = await releaseFromDirectory(await build(t));
  const { a } = await editor(t);
  await a.install(release);
  assert.equal(a.exports.greeting(), "Good day");
  a.context.settings.set("greeting", "Hi");
  assert.equal(a.exports.greeting(), "Hi");
  const url = a.exports.url("assets/hello.txt");
  assert.equal(
    await (await fetch(url.split("#")[0])).text(),
    "Hello from a file",
  );
  assert.throws(() => a.exports.url("assets/none.txt"), {
    code: "not_found",
    message: "Missing offline asset: assets/none.txt",
  });
  await a.restart();
  assert.equal(a.exports.greeting(), "Hi");
});

test("a package that lacks a file it names, or its build, is refused with its name", async (t) => {
  const directory = await build(t);
  const release = await releaseFromDirectory(directory);
  const { a } = await editor(t);
  const { "settings.schema.json": _, ...rest } = release.files;
  await assert.rejects(
    a.install({ ...release, files: rest }),
    /settings\.schema\.json/,
  );
  await rm(join(directory, "dist"), { recursive: true });
  await assert.rejects(
    releaseFromDirectory(directory),
    /No dist\/renderer\.js in .*Build the plugin first/,
  );
});
