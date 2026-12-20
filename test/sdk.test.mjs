import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import {
  buildCatalog,
  compile,
  packagePlugin,
} from "../packages/cli/build.mjs";
import {
  encodeCatalog,
  limits,
  readPackage,
} from "../packages/cli/catalog.mjs";
import { unzipSync } from "fflate";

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
test("rejects oversized manifests before replacing a working package", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const file = join(dir, "affine-plugin.json");
  const original = await readFile(file);
  const { id } = await packagePlugin(dir, out);
  const zip = await readFile(join(out, id + ".zip"));
  const padded = Buffer.alloc(256 * 1024 + 1, " ");
  original.copy(padded);
  await writeFile(file, padded);
  await assert.rejects(packagePlugin(dir, out), /too large/);
  assert.deepEqual(
    await readFile(join(out, id, "affine-plugin.json")),
    original,
  );
  assert.deepEqual(await readFile(join(out, id + ".zip")), zip);
  await writeFile(file, padded.subarray(0, -1));
  assert.equal((await packagePlugin(dir, out)).id, id);
});
test("asset paths must be portable and settings inside assets are packaged once", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const file = join(dir, "affine-plugin.json");
  const manifest = JSON.parse(await readFile(file));
  manifest.contributes.settings = { $ref: "./assets/settings.json" };
  await writeFile(file, JSON.stringify(manifest));
  await mkdir(join(dir, "assets"));
  await writeFile(join(dir, "assets/settings.json"), '{"type":"object"}');
  const { files, id } = await packagePlugin(dir, out);
  assert.equal(Object.keys(files).length, 3);
  assert.ok(files["assets/settings.json"]);
  await writeFile(join(dir, "assets/not portable.txt"), "test");
  await assert.rejects(packagePlugin(dir, out), /Invalid package path/);
  assert.equal(
    await readFile(join(out, id, "assets/settings.json"), "utf8"),
    '{"type":"object"}',
  );
});
test("a later build failure leaves the published catalog usable", async (t) => {
  const dir = await create(t);
  const cwd = resolve(dir, "..");
  const plugins = join(cwd, "plugins");
  const out = join(cwd, "catalog");
  const first = join(plugins, "first");
  const last = join(plugins, "last");
  const id = "org.example.template";
  await mkdir(plugins);
  await rename(dir, first);
  const buildAll = () =>
    execFileSync(process.execPath, [resolve("packages/cli/build.mjs"), "all"], {
      cwd,
      stdio: "pipe",
    });
  buildAll();
  const previous = await Promise.all(
    ["index.json", id + ".zip", id + "/dist/renderer.js"].map(async (name) => [
      name,
      await readFile(join(out, name)),
    ]),
  );
  await writeFile(join(out, "keep.txt"), "unrelated");
  await writeFile(join(first, "renderer.ts"), "export const version = 2;");
  await mkdir(last);
  await writeFile(join(last, "affine-plugin.json"), "{}");
  assert.throws(buildAll, /Invalid manifest/);
  for (const [name, content] of previous) {
    assert.deepEqual(await readFile(join(out, name)), content);
  }
  await rm(last, { recursive: true });
  buildAll();
  assert.notDeepEqual(await readFile(join(out, id + ".zip")), previous[1][1]);
  await rm(first, { recursive: true });
  buildAll();
  assert.deepEqual(JSON.parse(await readFile(join(out, "index.json"))), []);
  await assert.rejects(readFile(join(out, id + ".zip")), { code: "ENOENT" });
  assert.equal(await readFile(join(out, "keep.txt"), "utf8"), "unrelated");
});
test("publishing rolls back files already moved if a staged ZIP is missing", async (t) => {
  const dir = await create(t);
  const out = join(dir, "catalog");
  const publish = (populate) => buildCatalog(out, populate);
  await publish(async (stage) => [await packagePlugin(dir, stage)]);
  const id = "org.example.template";
  const original = await readFile(join(out, id + ".zip"));
  const index = await readFile(join(out, "index.json"));
  await writeFile(join(dir, "renderer.ts"), "export const version = 3;");
  await assert.rejects(
    publish(async (stage) => {
      const entry = await packagePlugin(dir, stage);
      await rm(join(stage, id + ".zip"));
      return [entry];
    }),
    { code: "ENOENT" },
  );
  assert.deepEqual(await readFile(join(out, "index.json")), index);
  assert.deepEqual(await readFile(join(out, id + ".zip")), original);
  assert.deepEqual(
    await readFile(join(out, id, "dist/renderer.js")),
    Buffer.from(unzipSync(original)["dist/renderer.js"]),
  );
});
test("catalog limits use UTF-8 bytes and the complete package budget", async (t) => {
  assert.throws(
    () => encodeCatalog(["ژ".repeat(limits.index / 2)]),
    /too large/,
  );
  assert.throws(() => encodeCatalog(Array(257).fill({})), /Too many plugins/);
  const dir = await create(t);
  const files = ["a.txt", "b.txt"];
  for (const file of files) {
    await writeFile(join(dir, file), "1234");
  }
  t.mock.property(limits, "asset", 4);
  t.mock.property(limits, "package", 8);
  assert.equal(readPackage(dir, files).size, 2);
  limits.package = 7;
  assert.throws(() => readPackage(dir, files), /too large/);
  limits.package = 8;
  limits.asset = 3;
  assert.throws(() => readPackage(dir, files), /too large/);
});
test("validates contextual actions before bundling", async (t) => {
  const dir = await create(t);
  const file = join(dir, "affine-plugin.json");
  const manifest = JSON.parse(await readFile(file));
  assert.equal(manifest.apiVersion, "^1.2.0");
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
