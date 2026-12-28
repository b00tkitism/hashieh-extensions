import assert from "node:assert/strict";
import { test } from "node:test";
import { createHTTP, createWorkspace } from "@hashieh-ext/test-kit";

// "-" tests the host that the installed package brings.
const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const service = "https://api.example.org/items";

const release = (fields = {}) => ({
  manifest: {
    id: "org.example.items",
    name: "Items",
    version: "1.0.0",
    sdkVersion: "1.0.0",
    tier: "stable",
    main: "dist/renderer.js",
    platforms: ["web"],
    capabilities: ["net"],
    hosts: ["api.example.org", "*"],
    ...fields,
  },
  create: () => ({}),
});

async function setup(context, options) {
  const http = createHTTP();
  const lab = await createWorkspace({ checkout, http });
  context.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(release(options));
  return { http, editor };
}

test("HTTP fixtures answer requests and record them", async (context) => {
  const { http, editor } = await setup(context);
  const { net } = editor.context;
  http.enqueue({ method: "POST", status: 201, body: { id: 1 } });
  http.enqueue({ url: service, headers: { "retry-after": "3" }, body: "text" });
  assert.equal(await (await net.fetch(service)).text(), "text");
  const created = await net.fetch(service, {
    method: "POST",
    headers: { authorization: "Bearer service" },
    body: "data",
  });
  assert.equal(created.status, 201);
  assert.deepEqual(await created.json(), { id: 1 });
  const [first, second] = http.calls;
  assert.deepEqual([first.method, first.url], ["GET", service]);
  assert.equal(second.body, "data");
  assert.equal(second.headers.authorization, "Bearer service");
  http.handle((request) => new Response(`for ${request.method}`));
  assert.equal(await (await net.fetch(service)).text(), "for GET");
});

test("HTTP fixtures fail like a browser: CORS, offline, abort and redirects", async (context) => {
  const { http, editor } = await setup(context);
  const { net } = editor.context;
  http.enqueue({ cors: false });
  await assert.rejects(net.fetch(service), { code: "unavailable" });
  await assert.rejects(net.fetch(service), { code: "unavailable" });
  editor.setOnline(false);
  const { length } = http.calls;
  await assert.rejects(net.fetch(service), { code: "offline" });
  assert.equal(http.calls.length, length);
  editor.setOnline(true);

  const controller = new AbortController();
  http.enqueue({ wait: new Promise(() => {}) });
  const waiting = net.fetch(service, { signal: controller.signal });
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(waiting, { name: "AbortError" });

  http.enqueue({ status: 302, headers: { location: "/next" } });
  http.enqueue({ url: "https://api.example.org/next", body: "moved" });
  const moved = await net.fetch(service, { method: "POST", body: "data" });
  assert.equal(moved.url, "https://api.example.org/next");
  assert.equal(await moved.text(), "moved");
  assert.equal(http.calls.at(-1).method, "GET");
  http.enqueue({
    status: 302,
    headers: { location: "https://other.example/" },
  });
  http.enqueue({});
  await assert.rejects(net.fetch(service), { code: "permission_denied" });
});

test("a test answers permission questions and changes them as in Settings", async (context) => {
  const { http, editor } = await setup(context, {
    optionalCapabilities: ["storage"],
  });
  const { net, permissions, storage } = editor.context;
  http.handle(() => new Response("ok"));
  const nas = "https://nas.example/";
  await assert.rejects(net.fetch(nas), { code: "permission_denied" });
  assert.deepEqual(editor.permissions.asked, ["net:nas.example"]);
  // A request never asks twice. Only the plugin's own button can.
  editor.permissions.answer(true);
  await assert.rejects(net.fetch(nas), { code: "permission_denied" });
  assert.equal(editor.permissions.asked.length, 1);
  assert.equal(await permissions.request("net:nas.example"), true);
  assert.equal((await net.fetch(nas)).status, 200);
  assert.throws(() => storage.device.set("a", 1), {
    code: "permission_denied",
  });
  assert.equal(await permissions.request("storage"), true);
  storage.device.set("a", 1);
  const changes = [];
  permissions.onDidChange((names) => changes.push(names));
  editor.permissions.set("storage", false);
  assert.deepEqual(changes, [["storage"]]);
  assert.equal(permissions.has("storage"), false);

  // Kept over a restart and an update, and asked again after an update that wants more.
  await editor.restart();
  assert.equal(editor.context.permissions.has("net:nas.example"), true);
  await editor.install(release({ version: "1.1.0", optionalCapabilities: ["storage"] }));
  assert.equal(editor.context.permissions.has("net:nas.example"), true);
  await editor.install(
    release({ version: "1.2.0", optionalCapabilities: ["storage", "comments.read"] }),
  );
  assert.equal(editor.context.permissions.has("net:nas.example"), false);
});

test("a workspace without an HTTP fixture reaches no network", async (context) => {
  const lab = await createWorkspace({ checkout });
  context.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(release());
  await assert.rejects(editor.context.net.fetch(service), {
    code: "unavailable",
  });
});
