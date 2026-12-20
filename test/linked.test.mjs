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
  const specs = new Map();
  const views = new Map();
  globalThis.HTMLElement = class {};
  globalThis.customElements = {
    define: (name, view) => views.set(name, view),
  };
  globalThis.__AFFINE_EXT__ = {
    modules: {
      "@blocksuite/affine/std": {
        BlockComponent: class {},
        LifeCycleWatcher: class {},
      },
      "@blocksuite/affine/std/inline": {
        InlineSpecExtension(spec) {
          specs.set(spec.name, spec);
          return spec;
        },
        InlineManagerExtension: identity,
      },
      "@blocksuite/affine/store": { Text: Y.Text, defineBlockSchema: identity },
      lit: { html: (strings, ...values) => ({ strings, values }) },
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
  const opened = [];
  const notices = [];
  const current = { id: "workspace", activeDocId: "doc" };
  const workspaceClosers = new Set();
  let activeChanged;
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
        () =>
          blocks.set(id, {
            flavour,
            parent,
            expression: props.expression,
            sourceDoc: props.sourceDoc,
          }),
        y.clientID,
      );
      return id;
    },
  };
  const handle = {
    id: store.id,
    blocks: () => [{ id: "source", text: text.toString() }],
    block: () => ({
      id: "source",
      text: text.toString(),
      flavour: "affine:paragraph",
    }),
    transact(fn) {
      transactions.push(current.activeDocId);
      return y.transact(fn, "ir.abnoos.linked");
    },
  };
  const ui = {
    quickPick: async ([first]) => first,
    input: async () => "target",
    injectStyle() {},
    notify: (message) => notices.push(message),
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
    signal: new AbortController().signal,
    log: console,
    workspaces: {
      get current() {
        return { ...current };
      },
      onDidClose(callback) {
        workspaceClosers.add(callback);
        return { dispose: () => workspaceClosers.delete(callback) };
      },
    },
    selection: { get: () => undefined },
    docs: {
      onDidChangeActive(callback) {
        activeChanged = callback;
      },
      get: async () => handle,
      list: () => ["doc", "sourceDoc", "other"],
      title: (_, id) => id,
      open: (_, doc, id) => opened.push([doc, id]),
    },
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
    specs,
    views,
    index,
    opened,
    notices,
    execute: (name, arg) => commands.get(`linked.${name}`)(arg),
    store,
    current,
    changeActive(doc) {
      current.activeDocId = doc;
      activeChanged({ ...current });
    },
    closeWorkspace() {
      for (const close of workspaceClosers) {
        close(current);
      }
    },
    ui,
    handle,
    transactions,
    updates,
    blocks,
    text,
  };
}

test("inline references preserve model offsets and adjacent text when Yjs merges runs", async (t) => {
  const { specs } = await fixture(t);
  const spec = specs.get("linkedReference");
  const attributes = { linkedReference: "source#mark", linkedDoc: "doc" };
  const token = "((source#mark))";
  assert.equal(spec.match({ insert: "ordinary", attributes }), false);
  assert.equal(spec.match({ insert: token }), false);
  assert.equal(spec.match({ insert: token.slice(0, -1), attributes }), false);
  for (const insert of [token, `${token} end`, `🌙${token}${token} after`]) {
    const delta = { insert, attributes };
    assert.ok(spec.match(delta));
    const parts = [];
    function collect(node) {
      if (Array.isArray(node)) return node.forEach(collect);
      if (!node?.strings) return;
      const markup = node.strings.join("");
      if (markup.includes("<linked-inline-reference")) {
        assert.match(markup, /<v-text hidden/);
        assert.deepEqual(node.values, ["source#mark", "doc", token]);
        parts.push(token);
      } else if (markup.includes("<affine-text")) {
        parts.push(node.values[0].insert);
      } else {
        node.values.forEach(collect);
      }
    }
    collect(spec.renderer({ delta }));
    assert.equal(parts.join(""), insert);
    assert.equal(
      parts.filter((p) => p === token).length,
      insert.split(token).length - 1,
    );
  }
});

test("inline, PDF, synced and tag links navigate to the displayed note even when IDs coincide", async (t) => {
  const { views, index, opened, notices } = await fixture(t);
  const Reference = views.get("linked-inline-reference");
  const Synced = views.get("linked-transclusion");
  const Query = views.get("linked-live-query");
  const reference = new Reference();
  reference.dataset = { ref: "shared", doc: "sourceDoc" };
  reference.getAttribute = () => reference.dataset.ref;
  reference.setAttribute = () => {};
  const synced = new Synced();
  synced.model = {
    props: { expression: "shared", sourceDoc: "sourceDoc", text: "fallback" },
  };
  const query = new Query();
  query.model = {
    flavour: "ir.abnoos.linked:query",
    props: { expression: "#topic" },
  };
  const row = { id: "shared", doc: "sourceDoc", text: "original" };
  index.get = async (_, doc = "other") => ({ ...row, doc });
  index.tagged = async () => [row];
  query.output = await query.compute();
  reference.connectedCallback();
  const click = () => reference.onclick({ stopPropagation() {} });
  click();
  await new Promise(setImmediate);
  reference.dataset.ref = "shared#annotation";
  click();
  await new Promise(setImmediate);
  const [pointer, keyboard] = synced.renderBlock().values;
  pointer();
  await new Promise(setImmediate);
  keyboard({ key: "Enter", preventDefault() {} });
  await new Promise(setImmediate);
  const [tagged] = query.renderBlock().values[1];
  tagged.values[0]();
  await new Promise(setImmediate);
  assert.deepEqual(opened, Array(5).fill(["sourceDoc", "shared"]));
  opened.length = 0;
  index.get = async (_, doc) => (doc ? undefined : { ...row, doc: "other" });
  click();
  await new Promise(setImmediate);
  assert.deepEqual(opened, []);
  assert.deepEqual(notices, ["Source no longer available"]);
  delete reference.dataset.doc;
  click();
  await new Promise(setImmediate);
  assert.deepEqual(opened, [["other", "shared"]]);
  reference.disconnectedCallback();
});

test("nested copies distinguish equal IDs in separate notes and stop on a real cycle", async (t) => {
  const { views, index } = await fixture(t);
  const Synced = views.get("linked-transclusion");
  const synced = new Synced();
  const embed = (sourceDoc) => ({
    flavour: "ir.abnoos.linked:transclusion",
    props: { expression: "shared", sourceDoc },
  });
  synced.model = embed("sourceDoc");
  const calls = [];
  index.get = async (id, doc) => {
    calls.push([id, doc]);
    return doc === "sourceDoc"
      ? { ...embed("other"), doc }
      : { doc, text: "Nested", children: [], props: {} };
  };
  assert.equal((await synced.compute()).trim(), "Nested");
  assert.deepEqual(calls, [
    ["shared", "sourceDoc"],
    ["shared", "other"],
  ]);
  index.get = async (_, doc) => ({
    ...embed(doc === "other" ? "sourceDoc" : "other"),
    doc,
  });
  assert.equal(await synced.compute(), "");
});

test("pending link lookups cannot override a later click, document switch or reopened workspace", async (t) => {
  const {
    views,
    index,
    current,
    opened,
    notices,
    closeWorkspace,
    changeActive,
  } = await fixture(t);
  const Synced = views.get("linked-transclusion");
  const copy = new Synced();
  copy.model = {
    props: { expression: "shared", sourceDoc: "sourceDoc", text: "fallback" },
  };
  let resolve;
  index.get = () =>
    new Promise((done) => {
      resolve = done;
    });
  const [click] = copy.renderBlock().values;
  click();
  current.id = "different workspace";
  resolve({ doc: "sourceDoc", id: "shared" });
  await new Promise(setImmediate);
  assert.deepEqual(opened, []);
  click();
  closeWorkspace();
  resolve({ doc: "sourceDoc", id: "shared" });
  await new Promise(setImmediate);
  assert.deepEqual(opened, []);
  click();
  current.activeDocId = "other";
  resolve({ doc: "sourceDoc", id: "shared" });
  await new Promise(setImmediate);
  assert.deepEqual(opened, []);
  click();
  changeActive("doc");
  changeActive("other");
  resolve(undefined);
  await new Promise(setImmediate);
  assert.deepEqual(notices, []);
  click();
  const first = resolve;
  copy.model.props.expression = "new";
  click();
  resolve({ doc: "sourceDoc", id: "new" });
  first({ doc: "sourceDoc", id: "shared" });
  await new Promise(setImmediate);
  assert.deepEqual(opened, [["sourceDoc", "new"]]);
  assert.deepEqual(notices, []);
});

test("choosing one of two equal block IDs preserves the note through insertion", async (t) => {
  const { ui, index, execute, text, blocks } = await fixture(t);
  class Element {
    children = [];
    value = "";
    style = {};
    append(...items) {
      this.children.push(...items);
    }
    replaceChildren() {
      this.children.length = 0;
    }
    setAttribute() {}
    removeAttribute() {}
    prepend() {}
  }
  globalThis.document = {
    createElement: () => new Element(),
    createElementNS: () => new Element(),
  };
  t.after(() => {
    delete globalThis.document;
  });
  let list;
  ui.openPanel = (_, mount) => {
    const root = new Element();
    const panel = mount(root);
    list = root.children[1];
    return panel;
  };
  const rows = ["doc", "other"].map((doc) => ({
    doc,
    id: "shared",
    text: `Answer from ${doc}`,
  }));
  index.search = async () => rows;
  index.get = async (id, doc = "other") =>
    rows.find((row) => row.id === id && row.doc === doc);
  for (const command of ["ref", "embed"]) {
    const pending = execute(command);
    await new Promise(setImmediate);
    assert.equal(list.children.length, 2);
    await list.children[0].onclick();
    await pending;
  }
  assert.equal(text.toDelta().at(-1).attributes.linkedDoc, "doc");
  assert.equal(blocks.get("2").sourceDoc, "doc");
});

test("a missing target or a changed insertion point leaves the document intact", async (t) => {
  const { index, execute, text, transactions } = await fixture(t);
  index.get = async () => undefined;
  for (const command of ["ref", "embed"]) {
    await assert.rejects(execute(command), /Source no longer available/);
  }
  index.get = async () => {
    text.insert(0, "New ");
    return { doc: "other", text: "target text" };
  };
  await assert.rejects(
    execute("ref", {
      workspace: "workspace",
      doc: "doc",
      id: "source",
      selected: "",
      offset: 2,
    }),
    /changed/,
  );
  assert.equal(text.toString(), "New original");
  assert.deepEqual(transactions, []);
});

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
