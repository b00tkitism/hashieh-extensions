import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { symlink } from "node:fs/promises";
import { compile, packagePlugin } from "../packages/cli/build.mjs";
import { unzipSync } from "fflate";
import { build } from "esbuild";

async function create(t) {
  const tmp = await mkdtemp(join(tmpdir(), "affine-plugin-"));
  t.after(() => rm(tmp, { force: true, recursive: true }));
  const dir = join(tmp, "template");
  execFileSync(process.execPath, [
    "packages/cli/create.mjs",
    "org.example.template",
    dir,
  ]);
  return dir;
}
test("create, build and package a command-only plugin without AFFiNE sources", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const result = await packagePlugin(dir, out);
  const zip = unzipSync(await readFile(join(out, result.id + ".zip")));
  assert.deepEqual(Object.keys(zip).sort(), [
    "affine-plugin.json",
    "dist/renderer.js",
  ]);
  assert.equal((await packagePlugin(dir, out)).zipSha256, result.zipSha256);
  await writeFile(join(dir, "THIRD-PARTY.txt"), "plugin notices");
  const withNotices = await packagePlugin(dir, out);
  assert.notEqual(withNotices.zipSha256, result.zipSha256);
  assert.match(withNotices.files["THIRD-PARTY.txt"], /^[a-f0-9]{64}$/);
  const packaged = unzipSync(await readFile(join(out, result.id + ".zip")));
  assert.equal(
    new TextDecoder().decode(packaged["THIRD-PARTY.txt"]),
    "plugin notices",
  );
  const plugin = await import(join(dir, "dist/renderer.js"));
  let handler, notice;
  plugin.activate({
    commands: {
      register: (id, fn) => {
        handler = fn;
      },
    },
    ui: { notify: (t) => (notice = t) },
  });
  handler();
  assert.equal(notice, "Hello from org.example.template");
});
test("validates contextual actions before bundling", async (t) => {
  const dir = await create(t);
  const file = join(dir, "affine-plugin.json");
  const manifest = JSON.parse(await readFile(file));
  assert.equal(manifest.apiVersion, "^1.1.0");
  const [cmd] = manifest.contributes.commands;
  assert.ok(cmd.editor.surfaces.includes("slash"));
  for (const changes of [
    { surfaces: ["toolbar", "more"] },
    { surfaces: ["other"] },
    { write: true },
    { selection: "unknown" },
    { title: "" },
    { flavours: [] },
    { aliases: [false] },
  ]) {
    cmd.editor = { surfaces: ["slash"], ...changes };
    await writeFile(file, JSON.stringify(manifest));
    await assert.rejects(compile(dir), /editor|workspace.write/);
  }
  cmd.icon = "<svg/>";
  await writeFile(file, JSON.stringify(manifest));
  await assert.rejects(compile(dir), /SVG/);
});
test("rewrites shared ESM to exact host identity, rejects private imports and wrong tier", async (t) => {
  const dir = await create(t);
  const src = join(dir, "renderer.ts");
  await writeFile(
    src,
    `import {Doc} from 'yjs'; export const activate=()=>Doc`,
  );
  await compile(dir);
  const Doc = class {};
  globalThis.__AFFINE_EXT__ = { modules: { yjs: { Doc } } };
  t.after(() => delete globalThis.__AFFINE_EXT__);
  assert.equal((await import(join(dir, "dist/renderer.js"))).activate(), Doc);
  for (const name of [
    "@affine/core/src/private",
    "@blocksuite/affine/std",
    "@blocksuite/affine/store/src/private",
  ]) {
    await writeFile(src, `import '${name}';`);
    await assert.rejects(
      compile(dir),
      /Unlisted shared module|Internals tier required/,
    );
  }
});
test("TSX uses the host JSX runtime and workers cannot import application modules", async (t) => {
  const dir = await create(t);
  await rm(join(dir, "renderer.ts"));
  await writeFile(
    join(dir, "renderer.tsx"),
    `export const activate=()=> <strong>Hello</strong>`,
  );
  await compile(dir);
  const jsx = (tag, props) => [tag, props.children];
  globalThis.__AFFINE_EXT__ = { modules: { "react/jsx-runtime": { jsx } } };
  t.after(() => delete globalThis.__AFFINE_EXT__);
  assert.deepEqual((await import(join(dir, "dist/renderer.js"))).activate(), [
    "strong",
    "Hello",
  ]);
  await writeFile(join(dir, "worker.ts"), `import "@affine/core"`);
  await assert.rejects(compile(dir), /Host modules require a renderer/);
});
test("Node SQLite mirrors changes, supports backlinks, refuses writes through query", async (t) => {
  const modules = await Promise.all(
    ["node", "renderer"].map(async (name) => {
      const result = await build({
        entryPoints: [resolve("plugins/block-index/" + name + ".ts")],
        bundle: true,
        format: "esm",
        platform: "node",
        write: false,
      });
      return import(
        "data:text/javascript;base64," +
          Buffer.from(result.outputFiles[0].contents).toString("base64")
      );
    }),
  );
  const [node, renderer] = modules;
  let change,
    close,
    blocks = [
      {
        id: "one",
        text: "((two)) ((file#page)) #research #research #پژوهش https://example.com/#fragment",
        flavour: "paragraph",
        children: [],
        props: {},
      },
    ];
  const ctx = {
    node: { call: async (name, ...args) => node[name](...args) },
    onDispose: () => {},
    log: console,
    workspaces: {
      current: { id: "w" },
      onDidOpen() {},
      onDidClose(fn) {
        close = fn;
      },
    },
    docs: {
      list: () => ["page"],
      get: async () => ({ blocks: () => blocks }),
      onDidChange: (_, fn) => {
        change = fn;
        return { dispose() {} };
      },
    },
  };
  const index = renderer.activate(ctx);
  assert.equal((await index.backlinks("two"))[0].id, "one");
  assert.equal((await index.backlinks("file"))[0].id, "one");
  const tags = await index.query(
    "SELECT tag.value AS name FROM blocks, json_each(blocks.tags) AS tag",
  );
  assert.deepEqual(
    tags.map((row) => row.name),
    ["research", "پژوهش"],
  );
  await assert.rejects(index.query("DELETE FROM blocks"), /SELECT/);
  blocks = [];
  change({ docId: "page", added: [], changed: [], removed: [] });
  assert.equal((await index.query("SELECT * FROM blocks")).length, 0);
  close();
});
test(
  "npm-style symlink dev command publishes changed code and a revision",
  { timeout: 30000 },
  async (t) => {
    const dir = await create(t);
    const bin = join(dir, "affine-plugin");
    await symlink(resolve("packages/cli/build.mjs"), bin);
    const child = spawn(process.execPath, [bin, "dev"], {
      cwd: dir,
      stdio: ["ignore", "pipe", "inherit"],
    });
    t.after(() => child.kill());
    const revision = async () => {
      const [message] = await once(child.stdout, "data");
      assert.match(message.toString(), /Rebuilt org.example.template/);
      return JSON.parse(await readFile(join(dir, "catalog/revision.json")))
        .time;
    };
    const initial = await revision();
    await writeFile(
      join(dir, "renderer.ts"),
      `export const activate=()=>12345`,
    );
    assert((await revision()) > initial);
    const mod = await import(
      join(dir, "catalog/org.example.template/dist/renderer.js")
    );
    assert.equal(mod.activate(), 12345);
    child.kill();
    await once(child, "close");
  },
);
