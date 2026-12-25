import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import * as Y from "yjs";
import { PluginError } from "../packages/api/errors.js";
import { rewrite } from "../packages/cli/build.mjs";

// Load the stable bundle with only its public SDK and shared Lit runtime.
async function fixture(t) {
  const { outputFiles } = await build({
    entryPoints: ["plugins/linked-blocks/renderer.ts"],
    bundle: true,
    format: "esm",
    write: false,
    plugins: [rewrite("stable")],
  });
  const specs = new Map();
  const views = new Map();
  globalThis.__AFFINE_EXT__ = {
    modules: {
      lit: {
        html: (strings, ...values) => ({ strings, values }),
        render: (template, el) => {
          el.template = template;
        },
      },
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
    get canWrite() {
      return !store.readonly;
    },
    insertInline(_, at, value, attrs) {
      text.insert(at, value, attrs);
    },
    insertCustomBlock({ flavour, props, text }) {
      store.schema.validate();
      const parent = store.addBlock("affine:paragraph", { text }, "note");
      return store.addBlock(flavour, props, parent);
    },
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
    controls: { field: () => document.createElement("input") },
    quickPick: async ([first]) => first,
    input: async () => "target",
    injectStyle() {},
    decorateText(options) {
      ui.decorations = options;
    },
    notify: (message) => notices.push(message),
  };
  const index = {
    onDidChange: () => ({ dispose() {} }),
    get: async () => ({
      doc: "sourceDoc",
      text: "target text",
      props: {},
      children: [],
    }),
  };
  plugin.configure({
    registerBlock: (spec) => views.set(spec.flavour, spec),
    registerInline: (spec) => specs.set(spec.name, spec),
  });
  let changed;
  let edited;
  const plugins = {
    exports: () => index,
    status: () => ({ status: "missing" }),
    onDidChange: (_, callback) => {
      changed = callback;
    },
    on(id, event, callback) {
      assert.deepEqual([id, event], ["ir.abnoos.annotations", "labels"]);
      edited = callback;
    },
    call: assert.fail,
  };
  plugin.activate({
    env: { supports: (feature) => feature === "plugin-services" },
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
    plugins,
    commands: { present() {}, register: (id, fn) => commands.set(id, fn) },
    ui,
    onDispose: (fn) => t.after(fn),
  });
  y.on("update", (_, origin) => updates.push({ origin, size: blocks.size }));
  t.after(() => {
    y.destroy();
    delete globalThis.document;
    delete globalThis.__AFFINE_EXT__;
  });
  return {
    specs,
    plugins,
    providerChanged: () => changed(),
    labelsChanged: () => edited({ doc: "sourceDoc", block: "shared" }),
    mount(flavour, expression, sourceDoc = "") {
      const spec = views.get("ir.abnoos.linked:" + flavour);
      const el = {};
      const model = {
        flavour: spec.flavour,
        props: { expression, sourceDoc },
        text: "fallback",
      };
      const view = spec.mount(el, model);
      t.after(() => view.dispose());
      return { el, model };
    },
    reference(linkedReference, linkedDoc) {
      globalThis.document = {
        createElement: () => ({ setAttribute() {}, remove() {} }),
      };
      let link;
      const view = specs.get("linkedReference").mount(
        {
          append(el) {
            link = el;
          },
        },
        { fields: { linkedReference, linkedDoc } },
      );
      t.after(() => view.dispose());
      return link;
    },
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

test("stable registration preserves historical attributes and Unicode tag offsets", async (t) => {
  const { specs, ui } = await fixture(t);
  const spec = specs.get("linkedReference");
  assert.deepEqual(spec.fields, ["linkedDoc"]);
  assert.equal(spec.prefix + "source#mark" + spec.suffix, "((source#mark))");
  assert.equal(specs.get("linkedTag").mark, "hashieh-tag");
  const text = "🌙 #one #دوم #deep/path invalid#tag";
  assert.deepEqual(
    [...ui.decorations.ranges(text)].map(({ start, end }) =>
      text.slice(start, end),
    ),
    ["#one", "#دوم", "#deep/path"],
  );
});

test("a line of code has no tags, in apps that say what the line is", async (t) => {
  const { ui } = await fixture(t);
  const found = (line) =>
    [...ui.decorations.ranges("#include <a.h>", line)].length;
  assert.equal(found({ flavour: "affine:code" }), 0);
  assert.equal(found({ flavour: "affine:paragraph" }), 1);
  assert.equal(found(), 1);
});

test("a failed query shows its message without a class name", async (t) => {
  const { mount, index } = await fixture(t);
  index.tagged = async () => {
    throw new PluginError("closed", "Closed workspace");
  };
  const { el } = mount("query", "#tag");
  await new Promise(setImmediate);
  assert.deepEqual(el.template.values, ["Closed workspace"]);
});

test("PDF labels fall back to the original token when the service is absent or withdrawn", async (t) => {
  const { reference, plugins, providerChanged } = await fixture(t);
  const link = reference("shared#highlight", "sourceDoc");
  await new Promise(setImmediate);
  assert.equal(link.textContent, "((shared#highlight))");
  const pending = Promise.withResolvers();
  plugins.status = () => ({ status: "available" });
  plugins.call = async (...args) => {
    assert.deepEqual(args, [
      "ir.abnoos.annotations",
      "resolve",
      "sourceDoc",
      "shared",
      "highlight",
    ]);
    return "PDF · p. 3 · Notes";
  };
  providerChanged();
  await new Promise(setImmediate);
  assert.equal(link.textContent, "PDF · p. 3 · Notes");
  plugins.call = () => pending.promise;
  providerChanged();
  await new Promise(setImmediate);
  plugins.status = () => ({ status: "inactive" });
  providerChanged();
  pending.resolve("stale");
  await new Promise(setImmediate);
  assert.equal(link.textContent, "((shared#highlight))");
});

test("a PDF label follows an edit of the highlight", async (t) => {
  const { reference, plugins, labelsChanged } = await fixture(t);
  let label = "PDF · p. 3 · Notes";
  let calls = 0;
  plugins.status = () => ({ status: "available" });
  plugins.call = async () => {
    calls++;
    return label;
  };
  const link = reference("shared#highlight", "sourceDoc");
  await new Promise(setImmediate);
  assert.equal(link.textContent, label);
  label = "PDF · p. 3 · Better notes";
  // Several edits at once need one new label.
  labelsChanged();
  labelsChanged();
  await new Promise((done) => setTimeout(done, 200));
  assert.equal(link.textContent, label);
  assert.equal(calls, 2);
});

test("inline, PDF, synced and tag links navigate to the displayed note even when IDs coincide", async (t) => {
  const { mount, reference, index, opened, notices } = await fixture(t);
  const row = {
    id: "shared",
    doc: "sourceDoc",
    text: "original",
    props: {},
    children: [],
  };
  index.get = async (_, doc = "other") => ({ ...row, doc });
  index.tagged = async () => [row];
  const synced = mount("transclusion", "shared", "sourceDoc");
  const query = mount("query", "#topic");
  let link = reference("shared", "sourceDoc");
  const click = () => link.onclick({ stopPropagation() {} });
  click();
  await new Promise(setImmediate);
  link = reference("shared#annotation", "sourceDoc");
  click();
  await new Promise(setImmediate);
  const [pointer, keyboard] = synced.el.template.values;
  pointer();
  await new Promise(setImmediate);
  keyboard({ key: "Enter", preventDefault() {} });
  await new Promise(setImmediate);
  const [tagged] = query.el.template.values[1];
  tagged.values[0]();
  await new Promise(setImmediate);
  assert.deepEqual(opened, Array(5).fill(["sourceDoc", "shared"]));
  opened.length = 0;
  index.get = async (_, doc) => (doc ? undefined : { ...row, doc: "other" });
  click();
  await new Promise(setImmediate);
  assert.deepEqual(opened, []);
  assert.deepEqual(notices, ["Source no longer available"]);
  link = reference("shared#annotation");
  click();
  await new Promise(setImmediate);
  assert.deepEqual(opened, [["other", "shared"]]);
});

test("nested copies distinguish equal IDs in separate notes and stop on a real cycle", async (t) => {
  const { mount, index } = await fixture(t);
  const embed = (sourceDoc) => ({
    flavour: "ir.abnoos.linked:transclusion",
    props: { expression: "shared", sourceDoc },
  });
  const calls = [];
  index.get = async (id, doc) => {
    calls.push([id, doc]);
    return doc === "sourceDoc"
      ? { ...embed("other"), doc }
      : { doc, text: "Nested", children: [], props: {} };
  };
  const synced = mount("transclusion", "shared", "sourceDoc");
  await new Promise(setImmediate);
  assert.equal(synced.el.template.values[2].values[0].trim(), "Nested");
  assert.match(synced.el.template.strings[0], /dir="auto"/);
  assert.deepEqual(calls, [
    ["shared", "sourceDoc"],
    ["shared", "other"],
  ]);
  index.get = async (_, doc) => ({
    ...embed(doc === "other" ? "sourceDoc" : "other"),
    doc,
  });
  const cycle = mount("transclusion", "shared", "sourceDoc");
  await new Promise(setImmediate);
  assert.equal(cycle.el.template.values[2].values[0], "fallback");
});

test("pending link lookups cannot override a later click, document switch or reopened workspace", async (t) => {
  const {
    mount,
    index,
    current,
    opened,
    notices,
    closeWorkspace,
    changeActive,
  } = await fixture(t);
  const copy = mount("transclusion", "shared", "sourceDoc");
  let resolve;
  index.get = () =>
    new Promise((done) => {
      resolve = done;
    });
  const [click] = copy.el.template.values;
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
