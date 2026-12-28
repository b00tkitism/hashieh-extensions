// Workers of a plugin in node:worker_threads, with the host's own limits,
// calls and cleanup.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace } from "@hashieh-ext/test-kit";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");

const echo = `
self.onmessage = ({ data }) => {
  if (data.throw) throw new Error("Broken " + data.throw);
  self.postMessage({ echo: data, name: self.name, dom: typeof document });
};
`;

const release = (worker) => ({
  manifest: {
    id: "org.example.echo",
    name: "Echo",
    version: "1.0.0",
    sdkVersion: "1.0.0",
    tier: "stable",
    main: "dist/renderer.js",
    platforms: ["web"],
    capabilities: [],
  },
  files: { "assets/worker.js": worker },
  create: () => ({ activate: (ctx) => ({ ctx }) }),
});

const next = (worker, type = "message") =>
  new Promise((done) => worker.addEventListener(type, done, { once: true }));

async function plugin(t, options = { worker: "threads" }, code = echo) {
  const lab = await createWorkspace({ checkout, ...options });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(release(code));
  return { editor, ctx: editor.context };
}

test("a worker runs the file of the package, without a DOM", async (t) => {
  const { ctx } = await plugin(t);
  const worker = ctx.createWorker("assets/worker.js");
  const answer = next(worker);
  worker.postMessage({ n: 1 });
  assert.deepEqual((await answer).data, {
    echo: { n: 1 },
    name: "org.example.echo/assets/worker.js",
    dom: "undefined",
  });
});

test("a worker tells of an error and lives on", async (t) => {
  const { ctx } = await plugin(t);
  const worker = ctx.createWorker("assets/worker.js");
  const error = next(worker, "error");
  worker.postMessage({ throw: "on purpose" });
  assert.match((await error).message, /Broken on purpose/);
  const answer = next(worker);
  worker.postMessage({ n: 2 });
  assert.deepEqual((await answer).data.echo, { n: 2 });
});

// "internal" also posts what the host keeps to itself in a browser.
const mirror = `
self.onmessage = ({ data }) => {
  if (data === "boom") throw new Error("boom");
  if (data === "internal") self.postMessage({ affineExt: "ready" });
  self.postMessage(data);
};
`;

// A page brings its own EventTarget, which calls handlers by itself.
for (const [where, options] of [
  ["without a page", {}],
  ["with dom", { dom: true }],
  ["with canvas", { canvas: true }],
]) {
  test(`the handlers of a worker run once each, ${where}`, async (t) => {
    const { ctx } = await plugin(t, { worker: "threads", ...options }, mirror);
    const worker = ctx.createWorker("assets/worker.js");
    const seen = [];
    const data = (name) => (event) => seen.push([name, event.data]);
    worker.addEventListener("message", data("first"));
    worker.onmessage = data("replaced");
    worker.addEventListener("message", data("last"));
    // A new handler takes the place of the old one, as in a browser.
    worker.onmessage = function (event) {
      assert.equal(this, worker);
      assert.ok(event instanceof MessageEvent);
      seen.push(["on", event.data]);
    };
    worker.onerror = (event) => seen.push(["onerror", event.message]);
    worker.addEventListener("error", () => seen.push(["error"]));
    const failed = next(worker, "error");
    for (const each of [1, "internal", "boom"]) worker.postMessage(each);
    await failed;
    const heard = (value) => ["first", "on", "last"].map((n) => [n, value]);
    assert.deepEqual(seen, [
      ...heard(1),
      ...heard("internal"),
      ["onerror", "boom"],
      ["error"],
    ]);

    worker.onmessage = null;
    assert.equal(worker.onmessage, null);
    seen.length = 0;
    const answer = next(worker);
    worker.postMessage(2);
    await answer;
    assert.deepEqual(seen, [
      ["first", 2],
      ["last", 2],
    ]);
  });
}

for (const [where, options] of [
  ["without a page", {}],
  ["with dom", { dom: true }],
]) {
  test(`what a handler of a worker throws is uncaught, ${where}`, async (t) => {
    const { ctx } = await plugin(t, { worker: "threads", ...options }, mirror);
    const worker = ctx.createWorker("assets/worker.js");
    const found = [];
    // Before the test runner hears of it.
    process.setUncaughtExceptionCaptureCallback((error) =>
      found.push(error.message),
    );
    t.after(() => process.setUncaughtExceptionCaptureCallback(null));
    worker.onmessage = () => {
      throw new Error("bug in plugin");
    };
    const answer = next(worker);
    worker.postMessage(1);
    await answer;
    await new Promise((done) => setTimeout(done, 20));
    assert.deepEqual(found, ["bug in plugin"]);
  });
}

test("disposing the plugin or the worker terminates it", async (t) => {
  const { editor, ctx } = await plugin(t);
  const own = ctx.createWorker("assets/worker.js");
  own.terminate();
  const worker = ctx.createWorker("assets/worker.js");
  let answered = false;
  worker.addEventListener("message", () => (answered = true));
  assert.equal(ctx.diagnostics.snapshot().resources.worker, 1);
  await editor.plugin("org.example.echo").disable();
  worker.postMessage({ n: 3 });
  await new Promise((done) => setTimeout(done, 300));
  assert.equal(answered, false);
});

test("without the option a worker says how to get one", async (t) => {
  const { ctx } = await plugin(t, {});
  assert.throws(
    () => ctx.createWorker("assets/worker.js"),
    /worker: "threads"/,
  );
});
