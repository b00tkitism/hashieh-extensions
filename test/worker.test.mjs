import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { compile } from "../packages/cli/build.mjs";

const listeners = new Set();
let rejected;
let sent = [];
let notify = () => {};
globalThis.addEventListener = (type, listener) => {
  if (type === "unhandledrejection") {
    rejected = listener;
    return;
  }
  assert.equal(type, "message");
  listeners.add(listener);
};
globalThis.postMessage = (message, transfer = []) => {
  // A real worker rejects values that cannot be cloned.
  sent.push(structuredClone(message, { transfer }));
  notify();
};
const { serveWorker } = await import("@hashieh-ext/api/worker");

function receive(data) {
  let stopped = false;
  for (const listener of listeners) {
    listener({ data, stopImmediatePropagation: () => (stopped = true) });
  }
  return stopped;
}
async function replies(count) {
  while (sent.length < count) {
    await new Promise((resolve) => (notify = resolve));
  }
  return sent.splice(0);
}

// WebKit reports a failed top-level await only to the worker itself.
rejected({ reason: new TypeError("no engine") });
const early = sent.splice(0);

const wait = Promise.withResolvers();
let reason;
serveWorker({
  add: ([a, b]) => a + b,
  async steps([count], { progress, transfer }) {
    for (let i = 0; i < count; i++) {
      progress(i);
    }
    const buffer = new ArrayBuffer(8);
    transfer([buffer]);
    return buffer;
  },
  fail() {
    throw Object.assign(new RangeError("too far"), { code: "far" });
  },
  unsendable: () => () => {},
  async slow(_, { signal }) {
    await wait.promise;
    reason = signal.reason;
    return 1;
  },
});

test("a worker reports that it could not start, but only before it serves", async () => {
  assert.equal(early.length, 1);
  assert.equal(early[0].affineExt, "failed");
  assert.equal(early[0].error.name, "TypeError");
  assert.equal(early[0].error.message, "no engine");
  rejected({ reason: new Error("later") });
  assert.deepEqual(
    sent.map((message) => message.affineExt),
    ["ready"],
  );
});

test("a worker announces itself and answers calls by name", async () => {
  assert.deepEqual(await replies(1), [{ affineExt: "ready" }]);
  assert.equal(
    receive({ affineExt: "call", id: 1, method: "add", args: [2, 3] }),
    true,
  );
  assert.deepEqual(await replies(1), [
    { affineExt: "result", id: 1, value: 5 },
  ]);
  receive({ affineExt: "call", id: 2, method: "steps", args: [2] });
  const messages = await replies(3);
  assert.deepEqual(
    messages.map((message) => message.affineExt),
    ["progress", "progress", "result"],
  );
  assert.equal(messages[2].value.byteLength, 8);
});

test("failures keep their name, message and code", async () => {
  receive({ affineExt: "call", id: 3, method: "fail", args: [] });
  receive({ affineExt: "call", id: 4, method: "toString", args: [] });
  receive({ affineExt: "call", id: 5, method: "unsendable", args: [] });
  const errors = new Map((await replies(3)).map((m) => [m.id, m.error]));
  assert.equal(errors.get(3).name, "RangeError");
  assert.equal(errors.get(3).message, "too far");
  assert.equal(errors.get(3).code, "far");
  assert.equal(errors.get(4).name, "PluginError");
  assert.equal(errors.get(4).code, "not_found");
  assert.equal(errors.get(5).name, "DataCloneError");
});

test("a cancelled call stops answering, and other messages are left alone", async () => {
  receive({ affineExt: "call", id: 6, method: "slow", args: [] });
  receive({ affineExt: "cancel", id: 6 });
  wait.resolve();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(reason.name, "AbortError");
  assert.deepEqual(sent, []);
  assert.equal(receive({ version: 1 }), false);
  assert.equal(receive(null), false);
});

test("the CLI builds worker.ts and every file in workers", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "plugin-workers-"));
  t.after(() => rm(dir, { recursive: true }));
  await writeFile(
    join(dir, "affine-plugin.json"),
    JSON.stringify({
      id: "org.example.workers",
      name: "Workers",
      version: "1.0.0",
      sdkVersion: "1.0.0",
      tier: "stable",
      main: "dist/renderer.js",
      platforms: ["web"],
    }),
  );
  await mkdir(join(dir, "workers"));
  await writeFile(join(dir, "renderer.ts"), "export const activate = 1;");
  for (const name of ["worker", "workers/layout", "workers/parse"]) {
    await writeFile(join(dir, `${name}.ts`), `postMessage("${name}");`);
  }
  await writeFile(join(dir, "workers/types.d.ts"), "export type A = 1;");
  await compile(dir);
  for (const name of ["worker", "workers/layout", "workers/parse"]) {
    assert.match(
      await readFile(join(dir, "dist", `${name}.js`), "utf8"),
      new RegExp(name),
    );
  }
  await assert.rejects(readFile(join(dir, "dist/workers/types.d.js")), {
    code: "ENOENT",
  });
});
