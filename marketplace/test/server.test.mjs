import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { mkdtemp, cp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { unzipSync, zipSync } from "fflate";
import { loadCatalog, marketplace } from "../server.mjs";

const roots = [resolve(import.meta.dirname, "../catalog")];
const graph = "ir.abnoos.graph";
const token = randomBytes(32).toString("hex");
const headers = {
  Authorization: "Bearer " + token,
  "Content-Type": "application/json",
};
async function setup(t) {
  const data = await mkdtemp(join(tmpdir(), "market-"));
  t.after(() => rm(data, { recursive: true, force: true }));
  async function start() {
    const app = marketplace({ token, data, roots });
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
test("public feeds contain verified files, unique IDs and a separate Android add-on", async (t) => {
  const { get } = await setup(t);
  const response = await get("/plugins/index.json");
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(
    (await response.json()).map((p) => p.id),
    [graph],
  );
  const web = await (await get("/web/plugins/index.json")).json();
  assert.equal(new Set(web.map((p) => p.id)).size, 6);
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
