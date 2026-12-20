import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import * as Y from "yjs";
import { z } from "zod";
import { rewrite } from "../packages/cli/build.mjs";

// Exercise the command handlers from the actual bundle. Stand in for the
// editor view classes so this suite also runs without an AFFiNE checkout.
async function fixture(t) {
  const { outputFiles } = await build({
    entryPoints: ["plugins/linked-blocks/renderer.ts"],
    bundle: true,
    format: "esm",
    write: false,
    plugins: [rewrite("internals")],
  });
  const identity = (value) => value;
  globalThis.HTMLElement = class {};
  globalThis.customElements = { define() {} };
  globalThis.__AFFINE_EXT__ = {
    modules: {
      "@blocksuite/affine/std": {
        BlockComponent: class {},
        LifeCycleWatcher: class {},
      },
      "@blocksuite/affine/std/inline": {
        InlineSpecExtension: identity,
        InlineManagerExtension: identity,
      },
      "@blocksuite/affine/store": { Text: Y.Text, defineBlockSchema: identity },
      zod: { z },
    },
  };
  const plugin = await import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].contents).toString("base64")
  );
  const y = new Y.Doc();
  const blocks = y.getMap("blocks");
  const text = new Y.Text("original");
  blocks.set("source", text);
  const commands = new Map();
  const updates = [];
  const transactions = [];
  const current = { id: "workspace", activeDocId: "doc" };
  const store = {
    id: "doc",
    readonly: false,
    schema: { validate() {} },
    getModelsByFlavour: () => [{ id: "note" }],
    // BlockSuite Text takes the inserted string before its offset.
    getBlock: () => ({
      model: {
        text: {
          length: text.length,
          insert: (value, at, attrs) => text.insert(at, value, attrs),
        },
      },
    }),
    addBlock(flavour, props, parent) {
      const id = String(blocks.size);
      // BlockSuite starts its own nested transaction with a client origin.
      y.transact(
        () => blocks.set(id, { flavour, parent, expression: props.expression }),
        y.clientID,
      );
      return id;
    },
  };
  const handle = {
    id: store.id,
    blocks: () => [{ id: "source", text: text.toString() }],
    transact(fn) {
      transactions.push(current.activeDocId);
      return y.transact(fn, "ir.abnoos.linked");
    },
  };
  const ui = {
    quickPick: async ([first]) => first,
    input: async () => "target",
    injectStyle() {},
  };
  const index = {
    onDidChange: () => ({ dispose() {} }),
    get: async () => ({ doc: "sourceDoc", text: "target text" }),
  };
  plugin.configure({
    editor: {
      onDidCreate: (fn) => fn({ isConnected: true, store }),
      registerSchema() {},
      registerView() {},
    },
  });
  plugin.activate({
    workspaces: { current },
    selection: { get: () => undefined },
    docs: { get: async () => handle },
    plugins: { exports: () => index },
    commands: { present() {}, register: (id, fn) => commands.set(id, fn) },
    ui,
    onDispose: (fn) => t.after(fn),
  });
  y.on("update", (_, origin) => updates.push({ origin, size: blocks.size }));
  t.after(() => {
    y.destroy();
    delete globalThis.HTMLElement;
    delete globalThis.customElements;
    delete globalThis.__AFFINE_EXT__;
  });
  return {
    execute: (name) => commands.get(`linked.${name}`)(),
    store,
    current,
    ui,
    handle,
    transactions,
    updates,
    blocks,
    text,
  };
}

test("linked commands batch the fallback and child, tag and reference under the document origin", async (t) => {
  const { execute, updates, transactions, blocks, text } = await fixture(t);
  for (const [command, size] of [
    ["collection", 3],
    ["embed", 5],
    ["tag", 5],
    ["ref", 5],
  ]) {
    await execute(command);
    assert.deepEqual(transactions.splice(0), ["doc"]);
    assert.deepEqual(updates.splice(0), [{ origin: "ir.abnoos.linked", size }]);
  }
  assert.equal(blocks.get("2").parent, "1");
  assert.equal(blocks.get("2").expression, "#target");
  assert.equal(blocks.get("4").parent, "3");
  assert.equal(text.toString(), "original #target((target))");
  const delta = text.toDelta();
  assert.equal(delta[1].attributes.linkedTag, "target");
  assert.equal(delta[2].attributes.linkedReference, "target");
  assert.equal(delta[2].attributes.linkedDoc, "sourceDoc");
});

test("cancellation, changed selection, permission loss and missing schemas leave no partial writes", async (t) => {
  const { execute, ui, store, current, handle, updates, blocks } =
    await fixture(t);
  ui.input = async () => null;
  await execute("embed");
  ui.input = async () => {
    current.activeDocId = "other";
    return "target";
  };
  await assert.rejects(execute("ref"), /Document changed/);
  current.activeDocId = "doc";
  ui.input = async () => "target";
  store.readonly = true;
  await assert.rejects(execute("tag"), /editable document/);
  store.readonly = false;
  store.schema.validate = () => {
    throw Error("missing child schema");
  };
  await assert.rejects(execute("collection"), /missing child schema/);
  handle.transact = () => {
    throw Error("Read-only document");
  };
  await assert.rejects(execute("ref"), /Read-only document/);
  assert.equal(blocks.size, 1);
  assert.deepEqual(updates, []);
});
