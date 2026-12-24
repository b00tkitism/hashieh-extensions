// Workers of a plugin in node:worker_threads, with the host's own limits,
// calls and cleanup.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace } from "@affine-ext/test-kit";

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

async function plugin(t, options = { worker: "threads" }) {
  const lab = await createWorkspace({ checkout, ...options });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(release(echo));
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
