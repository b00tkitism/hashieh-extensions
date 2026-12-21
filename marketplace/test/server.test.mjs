import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import { mkdtemp, cp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { unzipSync, zipSync } from "fflate";
import { packagePlugin } from "../../packages/cli/build.mjs";
import { loadCatalog, marketplace } from "../server.mjs";
import { editorAssets } from "../../addons/excalidraw/assets.ts";

const roots = [resolve(import.meta.dirname, "../catalog")];
const graph = "ir.abnoos.graph";
const boards = "ir.abnoos.excalidraw";
const token = randomBytes(32).toString("hex");
const headers = {
  Authorization: "Bearer " + token,
  "Content-Type": "application/json",
};
async function setup(t, catalogs = roots, previousRoots = []) {
  const data = await mkdtemp(join(tmpdir(), "market-"));
  t.after(() => rm(data, { recursive: true, force: true }));
  async function start() {
    const app = marketplace({ token, data, roots: catalogs, previousRoots });
    await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
    t.after(() => app.close());
    const get = (path, options) =>
      fetch(`http://127.0.0.1:${app.address().port}` + path, options);
    const selection = async () =>
      await (await get("/api/selection", { headers })).json();
    const change = async (id, status, target = "web", revision) =>
      get("/api/selection", {
        headers,
        method: "PUT",
        body: JSON.stringify({
          revision: revision ?? (await selection()).revision,
          id,
          target,
          status,
        }),
      });
    return {
      get,
      change,
      selection,
      close: () => new Promise((resolve) => app.close(resolve)),
    };
  }
  return { start, data, ...(await start()) };
}

async function extraCatalog(t, manifests) {
  const dir = await mkdtemp(join(tmpdir(), "extra-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const catalog = join(dir, "catalog");
  await writeFile(join(dir, "renderer.ts"), "export function activate() {}");
  const entries = [];
  for (const manifest of manifests) {
    await writeFile(
      join(dir, "affine-plugin.json"),
      JSON.stringify({
        name: manifest.id,
        version: "1.0.0",
        apiVersion: "^1.2.0",
        tier: "stable",
        main: "dist/renderer.js",
        ...manifest,
      }),
    );
    entries.push(await packagePlugin(dir, catalog));
  }
  await writeFile(join(catalog, "index.json"), JSON.stringify(entries));
  return [...roots, catalog];
}

test("older clients keep the original descriptor and bytes as new clients opt into a verified variant", async (t) => {
  const id = "org.example.variant";
  const base = { id, platforms: ["web"] };
  const old = await extraCatalog(t, [base]);
  const current = await extraCatalog(t, [
    { ...base, apiVersion: "^1.4", version: "2.0.0" },
  ]);
  const { get, change, selection } = await setup(t, current, old.slice(-1));
  const item = (await selection()).items.find((entry) => entry.id === id);
  assert.equal(item.version, "2.0.0");
  assert.equal(item.previousVersion, "1.0.0");
  assert.equal(item.apiVersion, "^1.4");
  assert.equal((await change(id, "enabled")).status, 200);
  const list = await (await get("/web/plugins/index.json")).json();
  const descriptor = list.find((item) => item.id === id);
  assert.equal(descriptor.version, "1.0.0");
  assert.equal(descriptor.variants.length, 1);
  const [variant] = descriptor.variants;
  assert.equal(variant.version, "2.0.0");
  const file = "affine-plugin.json";
  const path = `/web/plugins/${id}/${file}`;
  assert.equal((await (await get(path)).json()).version, "1.0.0");
  for (const entry of [descriptor, variant]) {
    const asset = await get(`${path}?sha256=${entry.files[file]}`);
    const bytes = await asset.text();
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      entry.files[file],
    );
    assert.equal(JSON.parse(bytes).version, entry.version);
  }
  assert.equal((await get(`${path}?sha256=unknown`)).status, 404);
  assert.equal((await change(id, "disabled")).status, 200);
  for (const entry of [descriptor, variant]) {
    assert.equal(
      (await get(`${path}?sha256=${entry.files[file]}`)).status,
      404,
    );
  }
});

test("one catalog publishes desktop, mobile, Android and web renderers without changing the add-on feed", async (t) => {
  const plugins = ["desktop", "mobile", "android", "web"].map((platform) => ({
    id: `org.example.${platform}`,
    platforms: [platform],
  }));
  const { get, selection, change, close, start } = await setup(
    t,
    await extraCatalog(t, plugins),
  );
  const { items } = await selection();
  for (const { id, platforms } of plugins) {
    const result = await change(id, "enabled");
    assert.equal(result.status, 200, id);
    const item = items.find((item) => item.id === id);
    const mobile = ["android", "mobile"].includes(platforms[0]);
    assert.deepEqual(item.feeds, mobile ? ["web", "android"] : ["web"]);
    assert.deepEqual(item.platforms, platforms);
    if (!mobile) {
      assert.equal((await change(id, "enabled", "android")).status, 400);
    }
    const asset = await get(`/web/plugins/${id}/dist/renderer.js`);
    assert.equal(asset.status, 200);
    assert.equal(asset.headers.get("access-control-allow-origin"), "*");
  }
  await close();
  const next = await start();
  const shared = await (await next.get("/web/plugins/index.json")).json();
  assert.deepEqual(
    shared.filter((p) => p.id.startsWith("org.example.")).map((p) => p.id),
    plugins.map((p) => p.id),
  );
  assert.deepEqual(
    (await (await next.get("/plugins/index.json")).json()).map((p) => p.id),
    [graph],
  );
  const { id } = plugins[0];
  assert.equal((await next.change(id, "removed")).status, 200);
  assert.equal(
    (await next.get(`/web/plugins/${id}/dist/renderer.js`)).status,
    404,
  );
});

test("all dependencies of a shared plugin must run together on at least one client", async (t) => {
  const desktop = "org.example.desktop";
  const browser = "org.example.browser";
  const common = "org.example.common";
  const mixed = "org.example.mixed";
  const { change, selection } = await setup(
    t,
    await extraCatalog(t, [
      { id: desktop, platforms: ["desktop"] },
      { id: browser, platforms: ["web"] },
      {
        id: common,
        platforms: ["web", "desktop"],
        dependencies: { [browser]: "^1" },
      },
      {
        id: mixed,
        platforms: ["web", "desktop"],
        dependencies: { [desktop]: "^1", [common]: "^1" },
      },
    ]),
  );
  for (const id of [desktop, browser, common]) {
    assert.equal((await change(id, "enabled")).status, 200);
  }
  const before = await selection();
  const result = await change(mixed, "enabled");
  assert.equal(result.status, 409);
  assert.match((await result.json()).error, /no common platform/i);
  assert.deepEqual(await selection(), before);
});

test("invalid saved selections cannot silently discard subsequent changes", async (t) => {
  const { data, close, start } = await setup(t);
  await close();
  const file = join(data, "selection.json");
  for (const invalid of [[], null, "", false, 0]) {
    const contents = JSON.stringify({ web: invalid, android: {} });
    await writeFile(file, contents);
    await assert.rejects(start(), /Invalid web selection/);
    assert.equal(await readFile(file, "utf8"), contents);
  }
});

test("selection requests enforce the 2 KiB limit in bytes before saving", async (t) => {
  const { get, selection } = await setup(t);
  const initial = await selection();
  const body = JSON.stringify({
    revision: initial.revision,
    id: graph,
    target: "web",
    status: "disabled",
    note: "界".repeat(600),
  });
  const submit = (body) =>
    get("/api/selection", { headers, method: "PUT", body });
  const allowed = body + " ".repeat(2048 - Buffer.byteLength(body));
  assert.equal((await submit(allowed + " ")).status, 413);
  assert.deepEqual(await selection(), initial);
  assert.equal((await submit(allowed)).status, 200);
  assert.equal((await selection()).state.web[graph], "disabled");
});

test("public feeds contain verified files, unique IDs and a separate Android add-on", async (t) => {
  const { get } = await setup(t);
  const response = await get("/plugins/index.json");
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(
    (await response.json()).map((p) => p.id),
    [graph],
  );
  const web = await (await get("/web/plugins/index.json")).json();
  assert.equal(web.length, 7);
  assert.equal(new Set(web.map((p) => p.id)).size, web.length);
  for (const entry of web) {
    for (const [path, digest] of Object.entries(entry.files)) {
      const file = await get(`/web/plugins/${entry.id}/${path}`);
      assert.equal(file.status, 200);
      assert.equal(
        createHash("sha256")
          .update(Buffer.from(await file.arrayBuffer()))
          .digest("hex"),
        digest,
      );
    }
    const zip = await get(`/download/${entry.id}.zip`);
    assert.equal(
      createHash("sha256")
        .update(Buffer.from(await zip.arrayBuffer()))
        .digest("hex"),
      entry.zipSha256,
    );
  }
});
test("Excalidraw ships offline in the shared catalog and respects existing selections", async (t) => {
  const { get, close, data, start, selection } = await setup(t);
  const { state } = await selection();
  assert.equal(state.web[boards], "enabled");
  assert(!Object.hasOwn(state.android, boards));
  const zip = await get(`/download/${boards}.zip`);
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  const parts = editorAssets.map((name) => files[name]);
  assert(parts.every((part) => part.length > 0 && part.length <= 256 * 1024));
  const js = inflateSync(Buffer.concat(parts)).toString();
  assert.match(js, /data:font\/woff2;base64,/);
  assert.doesNotMatch(js, /\.\/fonts\/[^"]+\.woff2/);
  assert.match(
    Buffer.from(files["THIRD-PARTY.txt"]).toString(),
    /2020 Excalidraw/,
  );
  const css = await get(`/web/plugins/${boards}/assets/editor.css`);
  assert.match(css.headers.get("content-type"), /^text\/css/);
  const path = `/plugins/${boards}/${editorAssets[0]}`;
  assert.equal((await get(path)).status, 404);
  await close();
  delete state.web[boards];
  await writeFile(join(data, "selection.json"), JSON.stringify(state));
  const next = await start();
  assert.deepEqual((await next.selection()).state, state);
  assert.equal((await next.get(`/web${path}`)).status, 404);
  assert.equal((await next.change(boards, "enabled")).status, 200);
  assert.equal((await next.get(`/web${path}`)).status, 200);
});
test("admin authorization, protected dependencies and Android duplicates", async (t) => {
  const { get, change, selection } = await setup(t);
  const initial = await selection();
  for (const method of ["GET", "PUT"]) {
    const response = await get("/api/selection", { method });
    assert.equal(response.status, 401);
    assert(!response.headers.has("access-control-allow-origin"));
  }
  assert.equal((await change("ir.abnoos.block-index", "disabled")).status, 409);
  assert.equal(
    (await change("ir.abnoos.linked", "enabled", "android")).status,
    400,
  );
  assert.equal((await change("unknown.package", "enabled")).status, 400);
  assert.deepEqual(await selection(), initial);
});
test("disable, uninstall, stale revision, restart and reinstall are independent across feeds", async (t) => {
  const { get, change, selection, close, start } = await setup(t);
  const initial = await selection();
  assert.equal((await change(graph, "disabled")).status, 200);
  assert.equal(
    (await get(`/web/plugins/${graph}/dist/renderer.js`)).status,
    404,
  );
  assert.equal((await get(`/plugins/${graph}/dist/renderer.js`)).status, 200);
  assert.equal(
    (await change(graph, "removed", "web", initial.revision)).status,
    409,
  );
  assert.equal((await change(graph, "removed", "android")).status, 200);
  assert.deepEqual(await (await get("/plugins/index.json")).json(), []);
  await close();
  const next = await start();
  const saved = await next.selection();
  assert.equal(saved.state.web[graph], "disabled");
  assert(!Object.hasOwn(saved.state.android, graph));
  assert.equal((await next.change(graph, "enabled", "android")).status, 200);
  assert.equal(
    (await next.get(`/plugins/${graph}/dist/worker.js`)).status,
    200,
  );
});
test("refuses modified assets, invalid credentials and duplicate catalogs", async (t) => {
  const { data } = await setup(t);
  assert.throws(() => marketplace({ data, token: "" }), /MARKET_ADMIN_TOKEN/);
  assert.throws(() => loadCatalog([...roots, ...roots]), /duplicate/);
  const copy = join(data, "copy");
  await cp(roots[0], copy, { recursive: true });
  await writeFile(join(copy, graph, "dist/worker.js"), "invalid");
  assert.throws(() => loadCatalog([copy]), /Integrity mismatch/);
});
test("a ZIP with a valid digest must deliver the same files as the feed", async (t) => {
  const { data } = await setup(t);
  const copy = join(data, "copy");
  await cp(roots[0], copy, { recursive: true });
  const index = join(copy, "index.json");
  const entries = JSON.parse(await readFile(index));
  const entry = entries.find((item) => item.id === graph);
  const path = join(copy, graph + ".zip");
  const files = unzipSync(await readFile(path));
  const renderer = "dist/renderer.js";
  const changed = files[renderer].slice();
  changed[0] ^= 1;
  const missing = { ...files };
  delete missing["dist/worker.js"];
  for (const contents of [
    { ...files, [renderer]: changed },
    { ...files, "assets/extra.txt": new Uint8Array(0) },
    missing,
  ]) {
    const zip = zipSync(contents);
    entry.zipSha256 = createHash("sha256").update(zip).digest("hex");
    await writeFile(path, zip);
    await writeFile(index, JSON.stringify(entries));
    assert.throws(() => loadCatalog([copy]), /ZIP contents/);
  }
});
test("a consistent package must still have a valid host manifest", async (t) => {
  const { data } = await setup(t);
  const copy = join(data, "copy");
  await cp(roots[0], copy, { recursive: true });
  const index = join(copy, "index.json");
  const entries = JSON.parse(await readFile(index));
  const entry = entries.find((item) => item.id === graph);
  const path = join(copy, graph + ".zip");
  const files = unzipSync(await readFile(path));
  const name = "affine-plugin.json";
  const manifest = JSON.parse(new TextDecoder().decode(files[name]));
  manifest.tier = "internals";
  delete manifest.engines;
  const bytes = Buffer.from(JSON.stringify(manifest));
  files[name] = bytes;
  const zip = zipSync(files);
  entry.files[name] = createHash("sha256").update(bytes).digest("hex");
  entry.zipSha256 = createHash("sha256").update(zip).digest("hex");
  await writeFile(join(copy, graph, name), bytes);
  await writeFile(path, zip);
  await writeFile(index, JSON.stringify(entries));
  assert.throws(() => loadCatalog([copy]), /Invalid manifest.*engines/);
});
test("catalog and file counts are checked before loading packages", async (t) => {
  const { data } = await setup(t);
  const path = join(data, "index.json");
  await writeFile(path, "[]".padEnd(2 * 1024 * 1024 + 1));
  assert.throws(() => loadCatalog([data]), /too large/);
  await writeFile(path, JSON.stringify(Array(257).fill({})));
  assert.throws(() => loadCatalog([data]), /Too many plugins/);
  const files = Object.fromEntries(
    Array.from({ length: 4097 }, (_, i) => [`assets/${i}`, "0".repeat(64)]),
  );
  await writeFile(path, JSON.stringify([{ id: graph, files }]));
  assert.throws(() => loadCatalog([data]), /Too many files/);
});
test("the base and extra catalogs must fit together in a client feed", async (t) => {
  const { data } = await setup(t);
  const path = join(data, "index.json");
  await writeFile(path, JSON.stringify(Array(251).fill({})));
  assert.throws(() => loadCatalog([...roots, data]), /Too many plugins/);
  await writeFile(
    path,
    JSON.stringify([{ value: "x".repeat(2 * 1024 * 1024 - 100) }]),
  );
  assert.throws(() => loadCatalog([...roots, data]), /catalog too large/);
});
