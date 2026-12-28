// examples/tasks-sync against a real server on this machine.
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { createHTTP, createWorkspace } from "@hashieh-ext/test-kit";
import { build } from "esbuild";

const checkout = process.argv[2] ?? "../affine";
const sdk = resolve(import.meta.dirname, "../..");
const service = "https://tasks.example.org";
const token = "not-a-real-token";
const otherToken = "not-a-real-token-either";

async function setup(context) {
  const root = await mkdtemp(join(tmpdir(), "tasks-sync-"));
  context.after(() => rm(root, { recursive: true }));
  const outfile = join(root, "renderer.mjs");
  await build({
    entryPoints: [join(sdk, "examples/tasks-sync/renderer.ts")],
    outfile,
    bundle: true,
    format: "esm",
    alias: { "@hashieh-ext/api": join(sdk, "packages/api/errors.js") },
  });
  const { activate } = await import(pathToFileURL(outfile));

  const tasks = new Map();
  const others = new Map([
    ["x", { id: "x", title: "Rest", done: false, version: 1 }],
  ]);
  const applied = new Map();
  const seen = [];
  const next = [];
  let version = 0;
  const change = (id, fields) =>
    tasks.set(id, { ...tasks.get(id), id, ...fields, version: ++version });
  change("a", { title: "Write", done: false });
  change("b", { title: "Send", done: false });
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += part;
    const { pathname, searchParams } = new URL(request.url, service);
    const { headers, method } = request;
    seen.push({ method, pathname, key: headers["idempotency-key"] });
    const send = (status, value, extra) =>
      response.writeHead(status, extra).end(JSON.stringify(value));
    const special = next.shift();
    await special?.wait;
    if (special?.status) return send(special.status, {}, special.headers);
    const own = {
      [`Bearer ${token}`]: { id: "alice", tasks },
      [`Bearer ${otherToken}`]: { id: "bob", tasks: others },
    }[headers.authorization];
    if (!own) return send(401, {});
    if (pathname === "/me") return send(200, { id: own.id });
    if (method === "GET") {
      const after = Number(searchParams.get("after"));
      const found = [...own.tasks.values()].filter(
        (task) => task.version > after,
      );
      const [task] = found.sort((a, b) => a.version - b.version);
      return send(200, {
        tasks: task ? [task] : [],
        cursor: String(task?.version ?? after),
        more: found.length > 1,
      });
    }
    const id = pathname.slice("/tasks/".length);
    const key = headers["idempotency-key"];
    if (!own.tasks.has(id)) return send(404, {});
    if (!applied.has(key)) {
      if (Number(headers["if-match"]) !== tasks.get(id).version) {
        return send(412, tasks.get(id));
      }
      change(id, JSON.parse(body));
      applied.set(key, tasks.get(id));
    }
    // The change is saved, but its answer is lost.
    if (special?.drop) return request.socket.destroy();
    if (special?.late) return send(special.late, {});
    send(200, applied.get(key));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const local = `http://127.0.0.1:${server.address().port}`;

  const http = createHTTP();
  http.handle((request) =>
    fetch(new Request(request.url.replace(service, local), request)),
  );
  const lab = await createWorkspace({ checkout, http });
  context.after(() => lab.dispose());
  const editor = await lab.editor("A");
  // The kit installs no settings file. The example works without one.
  const manifest = JSON.parse(
    await readFile(join(sdk, "examples/tasks-sync/affine-plugin.json")),
  );
  delete manifest.contributes.settings;
  await editor.install({
    manifest,
    create: () => ({ activate }),
  });
  // The first scheduled run finds no token. Later ones are minutes away.
  const ran = () =>
    editor.context.diagnostics
      .snapshot()
      .timings.some(({ name, count }) => name === "task:sync" && count);
  while (!ran()) await new Promise((resolve) => setTimeout(resolve, 5));
  const states = () =>
    Object.fromEntries(
      editor.exports.list().map(({ id, done, state }) => [id, [done, state]]),
    );
  return { editor, tasks, change, seen, next, states };
}

test("tasks-sync keeps its token secret, polls in pages and sends edits made offline", async (context) => {
  const { editor, tasks, change, seen, states } = await setup(context);
  await assert.rejects(editor.exports.sync(), { code: "permission_denied" });
  assert.equal(seen.length, 0);
  await editor.exports.connect("wrong");
  await assert.rejects(editor.exports.sync(), /refused the access token/);
  await editor.exports.connect(` ${token}\n`);
  await editor.exports.sync();
  assert.deepEqual(states(), { a: [false, "saved"], b: [false, "saved"] });
  assert.doesNotMatch(
    JSON.stringify(editor.context.storage.device.entries()),
    new RegExp(token),
  );

  change("b", { done: true });
  editor.setOnline(false);
  editor.exports.toggle("a", true);
  await assert.rejects(editor.exports.sync(), { code: "offline" });
  assert.deepEqual(states().a, [true, "waiting"]);
  await editor.restart();
  assert.deepEqual(states().a, [true, "waiting"]);
  editor.setOnline(true);
  await editor.exports.sync();
  assert.equal(tasks.get("a").done, true);
  assert.deepEqual(states(), { a: [true, "saved"], b: [true, "saved"] });
  // The host asked nothing: the manifest names this server.
  assert.deepEqual(editor.permissions.asked, []);
});

test("tasks-sync waits as long as a busy service asks", async (context) => {
  const { editor, next, seen } = await setup(context);
  await editor.exports.connect(token);
  next.push({ status: 429, headers: { "retry-after": "1" } });
  await assert.rejects(editor.exports.sync(), {
    code: "busy",
    retryAfterMs: 1000,
  });
  await assert.rejects(editor.exports.sync(), { code: "busy" });
  assert.equal(seen.length, 1);
  await new Promise((resolve) => setTimeout(resolve, 1050));
  await editor.exports.sync();
  assert.equal(editor.exports.list().length, 2);
});

test("tasks-sync applies a retried edit once", async (context) => {
  const { editor, next, seen, tasks, states } = await setup(context);
  await editor.exports.connect(token);
  await editor.exports.sync();
  editor.exports.toggle("a", true);
  next.push({ drop: true });
  await assert.rejects(editor.exports.sync(), { code: "unavailable" });
  const { version } = tasks.get("a");
  assert.deepEqual(states().a, [true, "waiting"]);
  await editor.exports.sync();
  assert.equal(tasks.get("a").version, version);
  assert.deepEqual(states().a, [true, "saved"]);
  const keys = seen.flatMap(({ key }) => (key ? [key] : []));
  assert(keys.length >= 2);
  assert.equal(new Set(keys).size, 1);
});

test("tasks-sync knows its own edit again after a lost answer", async (context) => {
  const { editor, next, seen, tasks, change, states } = await setup(context);
  await editor.exports.connect(token);
  await editor.exports.sync();
  editor.exports.toggle("a", true);
  next.push({ drop: true });
  await assert.rejects(editor.exports.sync(), { code: "unavailable" });
  assert.equal(tasks.get("a").done, true);
  // Nobody else changed the task, so there is nothing to ask.
  editor.exports.toggle("a", false);
  assert.deepEqual(states().a, [false, "waiting"]);
  await editor.exports.sync();
  assert.deepEqual(states().a, [false, "saved"]);
  assert.equal(tasks.get("a").done, false);

  // Back to what was sent: the answer settles both edits.
  editor.exports.toggle("a", true);
  next.push({ drop: true });
  await assert.rejects(editor.exports.sync(), { code: "unavailable" });
  editor.exports.toggle("a", false);
  editor.exports.toggle("a", true);
  const { version } = tasks.get("a");
  await editor.exports.sync();
  assert.deepEqual(states().a, [true, "saved"]);
  assert.equal(tasks.get("a").version, version);

  // An edit made while the one before is under way.
  const answer = Promise.withResolvers();
  next.push({ wait: answer.promise });
  editor.exports.toggle("a", false);
  const { length } = seen;
  const running = editor.exports.sync();
  while (seen.length === length) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  editor.exports.toggle("a", true);
  answer.resolve();
  await running;
  assert.equal(tasks.get("a").done, true);
  assert.deepEqual(states().a, [true, "saved"]);

  // Someone else did change it after the lost answer. Both edits survive a
  // restart, which also starts a sync of its own.
  editor.exports.toggle("a", false);
  next.push({ drop: true });
  await assert.rejects(editor.exports.sync(), { code: "unavailable" });
  editor.exports.toggle("a", true);
  change("a", { title: "Write more" });
  await editor.restart();
  await editor.exports.sync();
  assert.deepEqual(states().a, [true, "conflict"]);
  assert.equal(tasks.get("a").done, false);
});

test("tasks-sync keeps the newest version when the service repeats an old answer", async (context) => {
  const { editor, next, change, states } = await setup(context);
  await editor.exports.connect(token);
  await editor.exports.sync();
  editor.exports.toggle("a", true);
  // Saved, but reported as failed. The same sync still loads new tasks.
  next.push({ late: 500 });
  await assert.rejects(editor.exports.sync(), /500/);
  change("a", { title: "Write more", done: false });
  next.push({ status: 500 });
  await assert.rejects(editor.exports.sync(), /500/);
  await editor.exports.sync();
  assert.equal(editor.exports.list()[1].title, "Write more");
  assert.deepEqual(states().a, [false, "saved"]);
});

test("tasks-sync asks when someone else changed the same task", async (context) => {
  const { editor, tasks, change, states } = await setup(context);
  await editor.exports.connect(token);
  await editor.exports.sync();
  for (const [keep, done] of [
    ["theirs", false],
    ["mine", true],
  ]) {
    change("a", { done: false });
    await editor.exports.sync();
    editor.exports.toggle("a", true);
    change("a", { title: "Write more" });
    await editor.exports.sync();
    assert.deepEqual(states().a, [true, "conflict"]);
    assert.equal(tasks.get("a").done, false);
    editor.exports.resolve("a", keep);
    await editor.exports.sync();
    assert.equal(tasks.get("a").done, done);
    assert.deepEqual(states().a, [done, "saved"]);
  }
});

test("tasks-sync sends the other edits when the service refuses one", async (context) => {
  const { editor, tasks, change, next, seen, states } = await setup(context);
  change("c", { title: "Print", done: false });
  await editor.exports.connect(token);
  await editor.exports.sync();
  for (const id of ["a", "b", "c"]) editor.exports.toggle(id, true);
  // Someone deleted the first one, and the service does not accept the second.
  tasks.delete("a");
  next.push({}, { status: 422 });
  change("d", { title: "Read", done: false });
  await editor.exports.sync();
  assert.equal(tasks.get("c").done, true);
  assert.deepEqual(states(), {
    b: [true, "refused"],
    c: [true, "saved"],
    d: [false, "saved"],
  });
  // It waits for the user instead of being sent again and again.
  const patches = () => seen.filter(({ method }) => method === "PATCH").length;
  const before = patches();
  await editor.exports.sync();
  assert.equal(patches(), before);
  editor.exports.resolve("b", "mine");
  await editor.exports.sync();
  assert.equal(tasks.get("b").done, true);
  assert.deepEqual(states().b, [true, "saved"]);

  next.push({ status: 422 });
  editor.exports.toggle("b", false);
  await editor.exports.sync();
  editor.exports.resolve("b", "theirs");
  assert.deepEqual(states().b, [true, "saved"]);

  // A fault of the service may pass, so that edit is sent again.
  next.push({ status: 500 });
  editor.exports.toggle("b", false);
  editor.exports.toggle("c", false);
  await assert.rejects(editor.exports.sync(), /500/);
  assert.equal(tasks.get("c").done, false);
  assert.deepEqual(states().b, [false, "waiting"]);
  await editor.exports.sync();
  assert.equal(tasks.get("b").done, false);
});

test("tasks-sync keeps nothing after Disconnect, also during a sync", async (context) => {
  const { editor, next, seen } = await setup(context);
  const { device } = editor.context.storage;
  await editor.exports.connect(token);
  await editor.exports.sync();
  const answer = Promise.withResolvers();
  next.push({ wait: answer.promise });
  const { length } = seen;
  const running = editor.exports.sync().catch(({ name }) => name);
  while (seen.length === length) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  await editor.exports.disconnect();
  answer.resolve();
  const result = await running;
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(device.entries(), {});
  assert.equal(result, "AbortError");
  assert.equal(await editor.exports.connected(), false);
});

test("tasks-sync never mixes two accounts", async (context) => {
  const { editor, tasks, states } = await setup(context);
  await editor.exports.connect(token);
  await editor.exports.sync();
  // A new token of the same person keeps what was not sent.
  editor.exports.toggle("a", true);
  await editor.exports.connect(token);
  await editor.exports.sync();
  assert.equal(tasks.get("a").done, true);

  editor.exports.toggle("b", true);
  await editor.exports.connect(otherToken);
  await editor.exports.sync();
  assert.deepEqual(states(), { x: [false, "saved"] });
  assert.equal(tasks.get("b").done, false);
});
