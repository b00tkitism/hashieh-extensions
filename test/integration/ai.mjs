import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { links } from "../links.mjs";

const checkout = resolve(process.argv[2] ?? "../affine");
const tests = resolve(checkout, "packages/frontend/plugin-host/test");
const { createHost, fixture } = await import(pathToFileURL(resolve(tests, "host-fixture.mjs")));
const { Y: Yjs, loadModule } = await import(pathToFileURL(resolve(tests, "load-module.mjs")));
const packed = process.argv.includes("--packed");
const { activate } = packed
  ? await import(new URL("../../catalog/ir.abnoos.block-index/dist/renderer.js", import.meta.url))
  : await loadModule(new URL("../../plugins/block-index/renderer.ts", import.meta.url));
const manifest = JSON.parse(
  await readFile(
    new URL(
      packed
        ? "../../catalog/ir.abnoos.block-index/affine-plugin.json"
        : "../../plugins/block-index/affine-plugin.json",
      import.meta.url,
    ),
  ),
);

async function setup(context) {
  const runtime = createHost();
  runtime.account = "account";
  runtime.aiAccount = "account";
  const documents = new Map();
  function document(id, blocks) {
    const doc = new Yjs.Doc();
    for (const [key, text, props = {}] of blocks) {
      doc
        .getMap("blocks")
        .set(
          key,
        new Yjs.Map([
            ["sys:flavour", "affine:paragraph"],
          ["prop:text", new Yjs.Text(text)],
            ...Object.entries(props).map(([field, value]) => ["prop:" + field, value]),
          ]),
        );
    }
    documents.set(id, { loaded: true, spaceDoc: doc });
    return doc;
  }
  document("focused", [["target", "Do not send this source"]]);
  document("linked", [
    ["backlink", "A public backlink", { blockId: "target", pageId: "focused" }],
    ["private", "Unrelated private notes"],
  ]);
  document("denied", [["secret", "Denied content", { blockId: "target", pageId: "focused" }]]);
  const workspace = {
    id: "workspace",
    rootYDoc: new Yjs.Doc(),
    docCollection: {
      docs: documents,
      meta: { getDocMeta: (id) => ({ title: "Title " + id }) },
      slots: { docListUpdated: { subscribe: () => ({ unsubscribe() {} }) } },
    },
    engine: {
      doc: {
        waitForDocLoaded: async () => {},
        storage: { subscribeDocUpdate: () => () => {} },
      },
    },
  };
  const denied = new Set(["denied"]);
  runtime.binding.docReadPermission = async (_workspace, id) => !denied.has(id);
  runtime.binding.documents = (ws) => ({
    link: (target) => links.link(ws, target),
    watch: () => () => {},
  });
  runtime.binding.set(workspace, "focused");
  const source = fixture(manifest.id, manifest, { activate });
  await runtime.load([source]);
  await runtime.start();
  await runtime.activate(manifest.id);
  const identity = {
    account: "account",
    workspaceId: "workspace",
    docId: "focused",
    sessionId: "session",
    clientId: "client",
    editorStateId: "editor",
  };
  const list = () => runtime.ai.list(identity);
  const invoke = (
    input = { blockId: "target" },
    signal = new AbortController().signal,
    descriptor = list()[0],
  ) =>
    runtime.ai.invoke(
      {
        ...identity,
        signal,
        requestId: crypto.randomUUID(),
        current: () => true,
      },
      descriptor.id,
      descriptor.revision,
      input,
    );
  const snapshot = () =>
    Object.fromEntries([...documents].map(([id, value]) => [id, value.spaceDoc.toJSON()]));
  context.after(() => {
    for (const entry of runtime.entries.values()) entry.lifetime.dispose();
    runtime.binding.set();
    for (const entry of documents.values()) entry.spaceDoc.destroy();
    workspace.rootYDoc.destroy();
  });
  return { runtime, workspace, documents, denied, list, invoke, snapshot, source };
}

test(`actual ${packed ? "packed" : "source"} Block index exposes schema-validated backlinks through the host`, async (context) => {
  const state = await setup(context);
  const descriptor = state.list()[0];
  assert.equal(descriptor.id, "ir.abnoos.block-index:backlinks");
  assert.equal(descriptor.kind, "read");
  const before = state.snapshot();
  const result = await state.invoke();
  assert.deepEqual(
    result.results.map((item) => item.blockId),
    ["backlink"],
  );
  assert.equal(
    result.results[0].url,
    "https://app.test/workspace/workspace/linked?mode=page&blockIds=backlink",
  );
  assert.equal(result.complete, false);
  assert.equal(JSON.stringify(result).includes("Denied content"), false);
  assert.equal(JSON.stringify(result).includes("Unrelated private"), false);
  assert.deepEqual(state.snapshot(), before);
  for (const input of [
    { blockId: "target", limit: 21 },
    { blockId: "target", execute: "anything" },
    { blockId: 5 },
  ]) {
    await assert.rejects(state.invoke(input), { code: "invalid_request" });
  }
});

test("the real host rejects late or revoked backlink results without changing documents", async (context) => {
  const state = await setup(context);
  const before = state.snapshot();
  const started = Promise.withResolvers();
  const response = Promise.withResolvers();
  state.runtime.binding.docReadPermission = () => {
    started.resolve();
    return response.promise;
  };
  const controller = new AbortController();
  const pending = state.invoke({ blockId: "target" }, controller.signal);
  const cancelled = assert.rejects(pending, { code: "cancelled" });
  await started.promise;
  controller.abort();
  await cancelled;
  response.resolve(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  state.runtime.binding.docReadPermission = async () => false;
  await assert.rejects(state.invoke(), { code: "permission_denied" });
  assert.deepEqual(state.snapshot(), before);
  const descriptor = state.list()[0];
  state.runtime.entries.get(manifest.id).lifetime.dispose();
  assert.deepEqual(state.list(), []);
  await assert.rejects(
    state.invoke({ blockId: "target" }, new AbortController().signal, descriptor),
    { code: "tool_unavailable" },
  );
});
