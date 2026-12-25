import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import { mkdtemp, cp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { unzipSync, zipSync } from "fflate";
import semver from "semver";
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
async function setup(t, catalogs = roots, options = {}) {
  const data = await mkdtemp(join(tmpdir(), "market-"));
  t.after(() => rm(data, { recursive: true, force: true }));
  async function start() {
    const app = marketplace({
      token,
      data,
      roots: catalogs,
      ...options,
    });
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
        sdkVersion: "1.0.0",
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

test("operator catalogs reject conflicting availability and ambiguous descriptors", async (t) => {
  const [, dir] = await extraCatalog(t, [
    { id: "org.example.notes", platforms: ["web"] },
  ]);
  const index = join(dir, "index.json");
  const [entry] = JSON.parse(await readFile(index));
  for (const data of [
    [null],
    [entry, entry],
    [{ ...entry, variants: [] }],
    [{ ...entry, enabled: false }],
    [{ ...entry, enabled: "yes" }],
  ]) {
    await writeFile(index, JSON.stringify(data));
    assert.throws(() => loadCatalog([dir]), /Invalid|selection/);
  }
});

test("apps from before SDK 1.0 can be told to update, and others get the plugin", async (t) => {
  const plain = await setup(t);
  const { get, change } = await setup(t, roots, { noticeForOldApps: true });
  const read = async (from) => (await from("/web/plugins/index.json")).json();
  const own = new Map(
    (await read(plain.get)).map((entry) => [entry.id, entry]),
  );
  const entries = await read(get);
  assert.equal(entries.length, own.size);
  const file = async ({ id, files }, name) => {
    const response = await get(`/plugins/${id}/${name}?sha256=${files[name]}`);
    const body = Buffer.from(await response.arrayBuffer());
    assert.equal(
      createHash("sha256").update(body).digest("hex"),
      files[name],
      `${id}/${name}`,
    );
    return body;
  };
  for (const entry of entries) {
    // No client of today runs the descriptor itself.
    assert.equal(entry.sdkVersion, "0.0.0");
    assert.equal(entry.variants, undefined);
    const notice = JSON.parse(await file(entry, "affine-plugin.json"));
    // What the app of that time checked before it showed anything.
    assert.equal(notice.id, entry.id);
    assert.equal(notice.version, entry.version);
    assert.equal(notice.sdkVersion, undefined);
    assert.equal(notice.capabilities, undefined);
    assert.ok(notice.description.length <= 400);
    // Its plugin API was 1.4, so it never offers to run this.
    assert.equal(semver.satisfies("1.4.0", notice.apiVersion), false);
    const code = String(await file(entry, "dist/renderer.js"));
    assert.equal(code, "export {};\n");
    const [current] = entry.releases;
    assert.deepEqual(current.files, own.get(entry.id).files);
    const manifest = JSON.parse(
      await file({ id: entry.id, ...current }, "affine-plugin.json"),
    );
    for (const key of ["version", "sdkVersion", "platforms"]) {
      assert.deepEqual(current[key], manifest[key], key);
    }
    await file({ id: entry.id, ...current }, "dist/renderer.js");
  }
  await change(graph, "disabled");
  const off = entries.find(({ id }) => id === graph);
  const name = "affine-plugin.json";
  const { status } = await get(
    `/plugins/${graph}/${name}?sha256=${off.files[name]}`,
  );
  assert.equal(status, 404);
});

test("two published plugins cannot define the same command", async (t) => {
  const ids = ["org.first.tasks", "org.second.tasks"];
  const { change, selection } = await setup(
    t,
    await extraCatalog(
      t,
      ids.map((id) => ({
        id,
        platforms: ["web"],
        changelog: [
          { version: "1.0.0", notes: "First release.", breaking: true },
        ],
        contributes: { commands: [{ id: "tasks.add", title: "Add a task" }] },
      })),
    ),
  );
  assert.equal((await change(ids[0], "enabled")).status, 200);
  const refused = await change(ids[1], "enabled");
  assert.equal(refused.status, 409);
  const { error } = await refused.json();
  for (const text of [...ids, "tasks.add"]) {
    assert(error.includes(text), error);
  }
  const { items, state } = await selection();
  assert.equal(state.web[ids[1]], undefined);
  assert.equal(
    items.find(({ id }) => id === ids[1]).changelog,
    "1.0.0: Breaking. First release.",
  );
  assert.equal((await change(ids[0], "disabled")).status, 200);
  assert.equal((await change(ids[1], "enabled")).status, 200);
});

test("one command may belong to plugins that never run on the same client", async (t) => {
  const commands = [{ id: "tasks.add", title: "Add a task" }];
  const make = (id, platforms, more) => ({
    id,
    platforms,
    contributes: { commands },
    ...more,
  });
  const web = "org.first.tasks";
  const android = "org.second.tasks";
  const { change } = await setup(
    t,
    await extraCatalog(t, [
      make(web, ["web"]),
      make(android, ["android"]),
      // Its dependency keeps this one off the web.
      make("org.third.tasks", ["web", "desktop"], {
        dependencies: { "org.example.window": "^1" },
      }),
      { id: "org.example.window", platforms: ["desktop"] },
      make("org.fourth.tasks", ["mobile"]),
    ]),
  );
  for (const id of [web, android, "org.example.window", "org.third.tasks"]) {
    assert.equal((await change(id, "enabled")).status, 200, id);
  }
  const refused = await change("org.fourth.tasks", "enabled");
  assert.equal(refused.status, 409);
  const { error } = await refused.json();
  assert(error.includes(android) && !error.includes(web), error);
});

test("plugins that meet only on iOS cannot define the same command", async (t) => {
  const commands = [{ id: "tasks.add", title: "Add a task" }];
  const make = (id, platforms, more) => ({
    id,
    platforms,
    contributes: { commands },
    ...more,
  });
  const web = "org.first.tasks";
  const desktop = "org.second.tasks";
  const mobile = "org.third.tasks";
  const android = "org.fourth.tasks";
  const phone = "org.example.phone";
  const needsPhone = "org.fifth.tasks";
  const { change, close, data, selection, start } = await setup(
    t,
    await extraCatalog(t, [
      make(web, ["web", "ios"]),
      make(desktop, ["desktop", "ios"]),
      make(mobile, ["mobile"]),
      make(android, ["android"]),
      { id: phone, platforms: ["ios"] },
      // Its dependency leaves only iOS.
      make(needsPhone, ["mobile"], { dependencies: { [phone]: "^1" } }),
    ]),
  );
  for (const id of [web, android, phone]) {
    assert.equal((await change(id, "enabled")).status, 200, id);
  }
  for (const id of [desktop, mobile, needsPhone]) {
    const refused = await change(id, "enabled");
    assert.equal(refused.status, 409, id);
    const { error } = await refused.json();
    assert(error.includes(web) && error.includes("tasks.add"), error);
  }
  assert.equal((await change(web, "disabled")).status, 200);
  assert.equal((await change(needsPhone, "enabled")).status, 200);
  assert.equal((await change(needsPhone, "disabled")).status, 200);
  assert.equal((await change(web, "enabled")).status, 200);
  const { state } = await selection();
  await close();
  state.web[desktop] = "enabled";
  await writeFile(join(data, "selection.json"), JSON.stringify(state));
  const warn = t.mock.method(console, "warn", () => {});
  await start();
  const messages = warn.mock.calls.map(({ arguments: [text] }) => text);
  assert.equal(messages.length, 1);
  assert(messages[0].includes(web) && messages[0].includes(desktop));
});

test("a saved selection with a command conflict still starts and can be changed", async (t) => {
  const ids = ["org.first.tasks", "org.second.tasks"];
  const { change, close, data, selection, start } = await setup(
    t,
    await extraCatalog(
      t,
      ids.map((id) => ({
        id,
        platforms: ["web"],
        contributes: { commands: [{ id: "tasks.add", title: "Add a task" }] },
      })),
    ),
  );
  assert.equal((await change(ids[0], "enabled")).status, 200);
  const { state } = await selection();
  await close();
  // Saved by a release that did not check commands.
  state.web[ids[1]] = "enabled";
  await writeFile(join(data, "selection.json"), JSON.stringify(state));
  const warn = t.mock.method(console, "warn", () => {});
  const next = await start();
  const [message] = warn.mock.calls[0].arguments;
  assert(ids.every((id) => message.includes(id)) && /tasks\.add/.test(message));
  assert.deepEqual((await next.selection()).state, state);
  const list = await (await next.get("/web/plugins/index.json")).json();
  assert(ids.every((id) => list.some((entry) => entry.id === id)));
  assert.equal((await next.change(graph, "disabled")).status, 200);
  assert.equal((await next.change(ids[0], "disabled")).status, 200);
  assert.equal((await next.change(ids[0], "enabled")).status, 409);
});

test("one verified descriptor serves the same revision on every route", async (t) => {
  const { get, change, selection } = await setup(t);
  const item = (await selection()).items.find((entry) => entry.id === graph);
  assert.equal(item.sdkVersion, "1.0.0");
  assert(!("previousVersion" in item));
  const list = await (await get("/web/plugins/index.json")).json();
  const descriptor = list.find((entry) => entry.id === graph);
  assert.equal(descriptor.version, item.version);
  assert(!("variants" in descriptor));
  const file = "affine-plugin.json";
  const digest = descriptor.files[file];
  for (const prefix of ["/web/plugins/", "/plugins/"]) {
    const path = `${prefix}${graph}/${file}`;
    for (const suffix of ["", `?sha256=${digest}`]) {
      const bytes = await (await get(path + suffix)).text();
      assert.equal(createHash("sha256").update(bytes).digest("hex"), digest);
      assert.equal(JSON.parse(bytes).sdkVersion, item.sdkVersion);
    }
    for (const hash of ["", "unknown"]) {
      assert.equal((await get(`${path}?sha256=${hash}`)).status, 404);
    }
  }
  assert.equal((await change(graph, "disabled")).status, 200);
  assert.equal(
    (await get(`/plugins/${graph}/${file}?sha256=${digest}`)).status,
    404,
  );
});

test("one catalog publishes desktop, mobile, Android, iOS and web renderers", async (t) => {
  const plugins = ["desktop", "mobile", "android", "ios", "web"].map(
    (platform) => ({
      id: `org.example.${platform}`,
      platforms: [platform],
    }),
  );
  const { get, selection, change, close, start } = await setup(
    t,
    await extraCatalog(t, plugins),
  );
  const { items } = await selection();
  for (const { id, platforms } of plugins) {
    const result = await change(id, "enabled");
    assert.equal(result.status, 200, id);
    const item = items.find((item) => item.id === id);
    assert.deepEqual(item.platforms, platforms);
    assert.equal((await change(id, "enabled", "android")).status, 400);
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
    await (await next.get("/plugins/index.json")).json(),
    shared,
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

test("all clients receive the same verified files and unique IDs", async (t) => {
  const { get } = await setup(t);
  const response = await get("/plugins/index.json");
  assert.equal(response.headers.get("access-control-allow-origin"), "*");
  const web = await (await get("/web/plugins/index.json")).json();
  assert.deepEqual(await response.json(), web);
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
  assert.deepEqual(Object.keys(state), ["web"]);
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
  assert.equal((await get(path)).status, 200);
  await close();
  delete state.web[boards];
  await writeFile(join(data, "selection.json"), JSON.stringify(state));
  const next = await start();
  assert.deepEqual((await next.selection()).state, state);
  assert.equal((await next.get(`/web${path}`)).status, 404);
  assert.equal((await next.change(boards, "enabled")).status, 200);
  assert.equal((await next.get(`/web${path}`)).status, 200);
});
test("admin authorization, protected dependencies and unknown targets", async (t) => {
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
test("disable, uninstall, stale revision, restart and reinstall agree across routes", async (t) => {
  const { get, change, selection, close, start } = await setup(t);
  const initial = await selection();
  assert.equal((await change(graph, "disabled")).status, 200);
  assert.equal(
    (await get(`/web/plugins/${graph}/dist/renderer.js`)).status,
    404,
  );
  assert.equal((await get(`/plugins/${graph}/dist/renderer.js`)).status, 404);
  assert.equal(
    (await change(graph, "removed", "web", initial.revision)).status,
    409,
  );
  assert.equal((await change(graph, "removed")).status, 200);
  assert(
    !(await (await get("/plugins/index.json")).json()).some(
      (item) => item.id === graph,
    ),
  );
  await close();
  const next = await start();
  const saved = await next.selection();
  assert(!Object.hasOwn(saved.state.web, graph));
  assert.equal((await next.change(graph, "enabled")).status, 200);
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
