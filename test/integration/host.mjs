import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import "fake-indexeddb/auto";

// Use the checked-out host's own bundler and Yjs instance. Neither repo
// imports the other at runtime; these tests also work in a nested CI checkout.
const dir = resolve(
  process.argv[2] ?? "../affine",
  "packages/frontend/plugin-host/test",
);
const host = (file) => import(pathToFileURL(resolve(dir, file)));
const { createHost, fixture, id } = await host("host-fixture.mjs");
const { Y, loadModule } = await host("load-module.mjs");
const load = (path) => loadModule(new URL("../../" + path, import.meta.url));
const [{ activate }, { watchGraph }, { autosave, drafts }] = await Promise.all([
  load("plugins/block-index/renderer.ts"),
  load("addons/knowledge-graph/model.ts"),
  load("addons/excalidraw/drafts.ts"),
]);

function paragraph(doc, key, content) {
  const text = new Y.Text(content);
  doc.getMap("blocks").set(
    key,
    new Y.Map([
      ["sys:flavour", "affine:paragraph"],
      ["prop:text", text],
    ]),
  );
  return text;
}

async function setup(t) {
  const events = new EventEmitter();
  const runtime = createHost();
  runtime.account = crypto.randomUUID();
  const active = new Y.Doc();
  const text = paragraph(active, "one", "#local");
  const closed = new Y.Doc();
  const remote = new Y.Doc();
  const rich = paragraph(remote, "two", "#remote ((one))");
  const base = Y.encodeStateVector(remote);
  rich.format(0, 1, { reference: { pageId: "active" } });
  const partial = { bin: Y.encodeStateAsUpdate(remote, base) };
  const complete = { bin: Y.encodeStateAsUpdate(remote) };
  let trash = false;
  const storage = {
    subscribeDocUpdate(fn) {
      events.on("storage", fn);
      return () => events.off("storage", fn);
    },
    getDoc: async () => partial,
  };
  const ws = {
    id: "workspace",
    rootYDoc: new Y.Doc(),
    docCollection: {
      docs: new Map([
        ["active", { loaded: true, spaceDoc: active }],
        ["closed", { loaded: false, spaceDoc: closed, load: assert.fail }],
      ]),
      meta: {
        getDocMeta: (key) => ({ title: key, trash: trash && key === "closed" }),
      },
      slots: {
        docListUpdated: {
          subscribe(fn) {
            events.on("list", fn);
            return { unsubscribe: () => events.off("list", fn) };
          },
        },
      },
    },
    engine: {
      doc: {
        storage,
        waitForDocLoaded: async (key) => assert.equal(key, "active"),
      },
    },
  };
  runtime.binding.set(ws, "active");
  await runtime.load([
    fixture(
      id,
      { capabilities: ["storage", "ai.tools"] },
      { activate: (ctx) => ctx },
    ),
  ]);
  await runtime.start();
  const ctx = await runtime.activate(id);
  t.after(() => {
    runtime.binding.set();
    assert.equal(events.listenerCount("storage"), 0);
    assert.equal(events.listenerCount("list"), 0);
    for (const doc of [active, closed, remote, ws.rootYDoc]) {
      doc.destroy();
    }
  });
  return {
    ctx,
    runtime,
    ws,
    storage,
    complete,
    text,
    invalidate: () => events.emit("storage", { docId: "closed" }),
    trash(value) {
      trash = value;
      events.emit("list");
    },
  };
}

test(
  "host snapshots: incomplete updates, rich references, incremental edits, Trash and restore",
  { timeout: 5000 },
  async (t) => {
    const { ctx, storage, complete, text, trash, invalidate } = await setup(t);
    const index = activate(ctx);
    const graph = watchGraph(ctx, ctx.workspaces.current);
    t.after(() => graph.dispose());
    let settled = Promise.withResolvers();
    graph.show((data, left) => {
      if (!left) {
        settled.resolve(data);
      }
    });
    const tags = async () =>
      (await index.tags()).map((item) => item.tag).sort();
    assert.deepEqual(await tags(), ["local"]);
    const initial = await settled.promise;
    assert(initial.notes.find((note) => note.id === "closed").missing);
    settled = Promise.withResolvers();
    storage.getDoc = async () => complete;
    invalidate();
    text.insert(text.length, " #پژوهش");
    assert.deepEqual(await tags(), ["local", "remote", "پژوهش"]);
    assert.deepEqual(
      (await index.backlinks("one", 1, 0, "active")).map((row) => row.id),
      ["two"],
    );
    assert.deepEqual((await settled.promise).edges, [
      { from: "closed", to: "active" },
    ]);
    settled = Promise.withResolvers();
    trash(true);
    assert.deepEqual(await tags(), ["local", "پژوهش"]);
    assert.deepEqual(
      (await settled.promise).notes.map((note) => note.id),
      ["active"],
    );
    settled = Promise.withResolvers();
    trash(false);
    assert.deepEqual(await tags(), ["local", "remote", "پژوهش"]);
    assert.equal((await settled.promise).edges.length, 1);
  },
);

test(
  "host storage invalidations have bounded retries, and same-ID reopen drops in-flight results",
  { timeout: 5000 },
  async (t) => {
    const { ctx, runtime, ws, storage, complete, invalidate } = await setup(t);
    const index = activate(ctx);
    const graph = watchGraph(ctx, ctx.workspaces.current);
    t.after(() => graph.dispose());
    let reads = 0;
    storage.getDoc = async () => {
      reads++;
      invalidate();
      return complete;
    };
    assert.deepEqual(await index.tags(), [{ tag: "local", blocks: 1 }]);
    assert.equal(reads, 3);
    const settled = Promise.withResolvers();
    const hide = graph.show((data, left) => {
      if (!left) {
        settled.resolve(data);
      }
    });
    const latest = await settled.promise;
    assert(latest.notes.find((note) => note.id === "closed").missing);
    assert.equal(reads, 6);
    hide();
    const gate = Promise.withResolvers();
    storage.getDoc = () => gate.promise;
    const pending = index.tags();
    runtime.binding.set();
    runtime.binding.set(ws, "active");
    gate.resolve(complete);
    await assert.rejects(pending, /Workspace changed|aborted/i);
    storage.getDoc = async () => null;
    assert.deepEqual(await index.tags(), [{ tag: "local", blocks: 1 }]);
  },
);

test("the real local writer flushes the last drawing on workspace replacement and orders discard", async (t) => {
  const { ctx, runtime, ws } = await setup(t);
  let scene = "first";
  const snapshot = () => ({ name: "Plan", scene });
  const editor = autosave(ctx, "active", snapshot, assert.fail);
  editor.changed();
  editor.flush();
  scene = "last";
  editor.changed();
  runtime.binding.set();
  editor.close();
  runtime.binding.set(ws, "active");
  const store = await drafts(ctx, "active");
  const [entry] = await store.list();
  assert.equal(await store.get(entry), "last");
  const recovered = autosave(
    ctx,
    "active",
    snapshot,
    assert.fail,
    undefined,
    entry,
  );
  recovered.changed();
  recovered.flush();
  recovered.close(true);
  assert.deepEqual(await store.list(), []);
  assert.deepEqual(
    await (await ctx.storage.local.open("drafts:active")).keys(),
    [],
  );
});
