import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

// Only the controls used by the command and PDF layer mounts are needed.
// Run their actual event handlers against detached storage snapshots.
class Element {
  constructor(tag) {
    this.tag = tag;
  }
  children = [];
  style = {};
  classList = { add() {} };
  append(...items) {
    this.children.push(...items);
  }
  replaceChildren(...items) {
    this.children = items;
  }
  find(test) {
    if (test(this)) {
      return this;
    }
    for (const child of this.children) {
      const match = child.find?.(test);
      if (match) {
        return match;
      }
    }
  }
  setAttribute(name, value) {
    this[name] = value;
  }
  requestSubmit() {
    this.onsubmit({ preventDefault() {} });
  }
  querySelector() {}
  closest() {
    return this;
  }
  close() {
    this.closed = true;
  }
  addEventListener(type, handler) {
    this[`on${type}`] = handler;
  }
  prepend() {}
  removeAttribute() {}
}

async function fixture(t, plugin) {
  const { outputFiles } = await build({
    entryPoints: [`plugins/${plugin}/renderer.ts`],
    format: "esm",
    bundle: true,
    write: false,
  });
  const { activate } = await import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].contents).toString("base64")
  );
  globalThis.document = {
    createElement: (tag) => new Element(tag),
    createElementNS: (_, tag) => new Element(tag),
  };
  t.after(() => {
    delete globalThis.document;
  });
  const commands = new Map();
  const slots = new Map();
  const notices = [];
  const block = { id: "b", text: "Answer", props: { sourceId: "pdf" } };
  const metadata = new Map();
  const workspace = new Map();
  const storage = (map) => ({
    get: (key) => structuredClone(map.get(key)),
    set: (key, value) => map.set(key, structuredClone(value)),
    entries: () => structuredClone(Object.fromEntries(map)),
    delete: (key) => map.delete(key),
    onDidChange() {},
  });
  const doc = {
    id: "d",
    canWrite: true,
    block: () => block,
    blocks: () => [block],
    ext: () => storage(metadata),
    onDidChange() {},
    transact(fn) {
      assert.ok(doc.canWrite);
      fn();
    },
  };
  const current = { id: "w", activeDocId: doc.id };
  let panel;
  const ui = {
    slots: { register: (id, mount) => slots.set(id, mount) },
    injectStyle() {},
    registerBlockMarkers: () => ({ set() {} }),
    confirm: async () => true,
    input: async () => "Draft",
    notify: (message) => notices.push(message),
    openPanel(_, mount) {
      panel = new Element("dialog");
      return mount(panel);
    },
  };
  activate({
    signal: new AbortController().signal,
    commands: { register: (id, fn) => commands.set(id, fn), present() {} },
    selection: {
      get: () => ({ workspace: current.id, doc: doc.id, id: block.id }),
    },
    plugins: {
      exports: () => ({ backlinks: async () => [], onDidChange() {} }),
    },
    docs: {
      get: async () => doc,
      list: () => [doc.id],
      onDidChangeActive() {},
    },
    workspaces: { current, onDidOpen() {}, onDidClose() {} },
    storage: { workspace: storage(workspace) },
    log: console,
    ui,
    onDispose: (fn) => t.after(fn),
  });
  return {
    block,
    current,
    doc,
    metadata,
    notices,
    slots,
    workspace,
    ui,
    command: (name) => commands.get(name)(),
    find: (test) => panel.find(test),
    click: (label) => panel.find((el) => el.textContent === label).onclick(),
  };
}

test("stale property changes preserve nested values, deletions and the draft", async (t) => {
  const { command, click, find, metadata, ui, current } = await fixture(
    t,
    "workbench",
  );
  metadata.set("Orbit", { rank: 1 });
  const newer = { rank: 2, planet: { rings: true } };
  await command("blocks.inspect");
  await click("Edit");
  const field = find((el) => el.tag === "input" && !el.readOnly);
  field.value = '{"rank":3}';
  metadata.set("Orbit", newer);
  await click("Save property");
  assert.deepEqual(metadata.get("Orbit"), newer);
  assert.match(find((el) => el.role === "alert").textContent, /changed/);
  assert.equal(field.value, '{"rank":3}');
  metadata.delete("Orbit");
  await click("Save property");
  assert.equal(metadata.has("Orbit"), false);
  metadata.set("Orbit", newer);
  await command("blocks.inspect");
  ui.confirm = async () => {
    metadata.set("Orbit", false);
    return true;
  };
  await click("Delete");
  assert.equal(metadata.get("Orbit"), false);
  await command("blocks.inspect");
  await click("Edit");
  find((el) => el.tag === "input" && !el.readOnly).value = "true";
  current.activeDocId = "other";
  await click("Save property");
  assert.equal(metadata.get("Orbit"), false);
  assert.match(find((el) => el.role === "alert").textContent, /unavailable/);
});

test("card changes are detected even when the displayed cloze stays the same", async (t) => {
  const { command, click, metadata, workspace, block } = await fixture(
    t,
    "flashcards",
  );
  const card = { doc: "d", block: "b", state: { due: "2026-01-01" } };
  workspace.set("deck", { "d:b": card });
  metadata.set("question", "Original");
  metadata.set("cloze", { text: block.text, offset: 0 });
  await command("flashcards.edit");
  metadata.set("question", "New fallback");
  await click("Remove card");
  assert.equal(metadata.get("question"), "New fallback");
  assert.deepEqual(workspace.get("deck")["d:b"], card);
});

test("an open card cannot reset a later review or edit or remove a changed source", async (t) => {
  const { command, click, metadata, workspace, block, notices } = await fixture(
    t,
    "flashcards",
  );
  const card = { doc: "d", block: "b", state: { due: "2026-01-01" } };
  const open = () => command("flashcards.edit");
  workspace.set("deck", { "d:b": card });
  metadata.set("question", "Original");
  await open();
  metadata.set("question", "Changed");
  await click("Edit question");
  assert.equal(metadata.get("question"), "Changed");
  await open();
  card.state.due = "2030-01-01";
  await click("Reset schedule");
  assert.deepEqual(workspace.get("deck")["d:b"], card);
  await open();
  block.text = "Updated answer";
  await click("Remove card");
  assert.equal(metadata.get("question"), "Changed");
  assert.deepEqual(workspace.get("deck")["d:b"], card);
  metadata.clear();
  await open();
  metadata.set("question", "Restored");
  await click("Remove card");
  assert.deepEqual(workspace.get("deck")["d:b"], card);
  assert.equal(notices.filter((msg) => msg.includes("Card changed")).length, 4);
  await open();
  await click("Edit question");
  assert.equal(metadata.get("question"), "Draft");
  await open();
  const other = { ...card, block: "other" };
  workspace.get("deck")["d:other"] = other;
  await click("Remove card");
  assert.deepEqual(workspace.get("deck"), { "d:other": other });
  assert.equal(block.text, "Updated answer");
});

test("a PDF dialog protects the selected highlight and merges unrelated edits", async (t) => {
  const { click, slots, metadata, block, doc, find } = await fixture(
    t,
    "annotations",
  );
  const original = {
    id: "mark",
    note: "Original",
    x: 0.1,
    y: 0.2,
    width: 0.4,
    height: 0.1,
  };
  const changed = { ...original, note: "Changed" };
  const other = { ...original, id: "other" };
  const mount = async () => {
    const root = new Element("root");
    slots.get("annotation.layer")(root, { blobId: "pdf", page: 0 });
    await new Promise(setImmediate);
    root.find((el) => el.title === "Original").onclick();
  };
  const submit = () => {
    find((el) => el.tag === "input").value = "Draft";
    find((el) => el.tag === "form").requestSubmit();
  };
  metadata.set("page:0", [original]);
  await mount();
  const details = find((el) => el.tag === "dialog");
  let stopped = 0;
  const stopPropagation = () => stopped++;
  details.onpointerdown({ stopPropagation });
  await click("Edit note");
  const input = find((el) => el.tag === "dialog");
  input.onpointerdown({ stopPropagation });
  input.onkeydown({ key: "Escape", stopPropagation, preventDefault() {} });
  assert.equal(stopped, 3);
  assert.equal(input.closed, true);
  assert.equal(details.closed, undefined);
  assert.deepEqual(metadata.get("page:0"), [original]);
  await mount();
  await click("Edit note");
  metadata.set("page:0", [changed]);
  submit();
  assert.deepEqual(metadata.get("page:0"), [changed]);
  assert.equal(find((el) => el.tag === "input").value, "Draft");
  assert.match(find((el) => el.role === "alert").textContent, /changed/);
  assert.equal(find((el) => el.tag === "dialog").closed, undefined);
  metadata.set("page:0", [original]);
  await mount();
  metadata.set("page:0", [changed]);
  await click("Delete");
  assert.deepEqual(metadata.get("page:0"), [changed]);
  metadata.set("page:0", [original]);
  await mount();
  await click("Edit note");
  metadata.set("page:0", [other, original]);
  submit();
  assert.deepEqual(metadata.get("page:0"), [
    other,
    { ...original, note: "Draft" },
  ]);
  metadata.set("page:0", [original]);
  await mount();
  block.props.sourceId = "replacement";
  await click("Delete");
  assert.deepEqual(metadata.get("page:0"), [original]);
  block.props.sourceId = "pdf";
  doc.canWrite = false;
  await mount();
  assert.ok(find((el) => el.textContent === "Copy reference"));
  assert.equal(
    find((el) => el.textContent === "Delete"),
    undefined,
  );
  assert.equal(
    find((el) => el.textContent === "Edit note"),
    undefined,
  );
});
