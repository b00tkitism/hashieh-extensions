import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { PluginError } from "../packages/api/errors.js";

// Only the controls used by the command and PDF layer mounts are needed.
// Run their actual event handlers against detached storage snapshots.
class Element {
  constructor(tag) {
    this.tag = tag;
  }
  children = [];
  style = {};
  dataset = {};
  value = "";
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
  const presenters = new Map();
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
    records: () => storage(metadata),
    onDidChange() {},
    transact(fn) {
      assert.ok(doc.canWrite);
      fn();
    },
  };
  const current = { id: "w", activeDocId: doc.id };
  const visible = new Set([doc.id]);
  const listeners = new Set();
  const docs = {
    get: async () => doc,
    list: () => [...visible],
    onDidChangeActive() {},
    onDidChange(ws, fn) {
      assert.equal(ws.id, current.id);
      listeners.add(fn);
      return { dispose: () => listeners.delete(fn) };
    },
  };
  let panel;
  const drafts = [];
  const ui = {
    slots: { register: (id, mount) => slots.set(id, mount) },
    injectStyle() {},
    registerBlockMarkers: () => ({ set() {} }),
    confirm: async () => true,
    input: async (_label, _initial, options) => {
      drafts.push(options?.draft);
      return "Draft";
    },
    notify: (message) => notices.push(message),
    controls: {
      field: (label, options) =>
        Object.assign(new Element("input"), { "aria-label": label }, options),
      textarea: (label, value) =>
        Object.assign(new Element("textarea"), { "aria-label": label, value }),
      button: (textContent, options) =>
        Object.assign(new Element("button"), { textContent }, options),
      footer: (children) => {
        const footer = new Element("div");
        footer.classList?.add("footer");
        footer.append(...children);
        return footer;
      },
    },
    dismiss(element) {
      element.close();
      return true;
    },
    openPanel(_, mount, options) {
      drafts.push(options?.draft);
      panel = new Element("dialog");
      const current = panel;
      return mount(current, {
        close: () => current.close(),
        onKeyDown: (fn) => current.addEventListener("keydown", fn),
      });
    },
  };
  const schedules = storage(workspace);
  let changed;
  schedules.onDidChange = (fn) => {
    changed = fn;
  };
  activate({
    signal: new AbortController().signal,
    env: { supports: () => false },
    commands: {
      register: (id, fn) => commands.set(id, fn),
      present: (id, fn) => presenters.set(id, fn),
    },
    selection: {
      get: () => ({ workspace: current.id, doc: doc.id, id: block.id }),
    },
    plugins: {
      exports: () => ({ backlinks: async () => [], onDidChange() {} }),
    },
    docs,
    workspaces: {
      current,
      onDidOpen() {},
      onDidClose: () => ({ dispose() {} }),
    },
    storage: { workspace: schedules },
    log: console,
    ui,
    onDispose: (fn) => t.after(fn),
  });
  return {
    drafts,
    presenters,
    schedules,
    notifyStorage: (keys) => changed(keys),
    block,
    current,
    doc,
    docs,
    setVisible(id, show) {
      if (show) {
        visible.add(id);
      } else {
        visible.delete(id);
      }
      for (const fn of listeners) {
        fn({ docId: id, added: [], changed: [], removed: [] });
      }
    },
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

test("flashcard toolbar lookups reuse the badge index until schedules change", async (t) => {
  const { presenters, metadata, workspace, schedules, notifyStorage } =
    await fixture(t, "flashcards");
  metadata.set("question", "Capital of France?");
  const at = { doc: "d", id: "b", selected: "Paris" };
  const add = presenters.get("flashcards.add");
  const edit = presenters.get("flashcards.edit");
  assert.equal(add(at, "mobile"), "Hide answer");
  let scans = 0;
  const entries = schedules.entries;
  schedules.entries = () => {
    scans++;
    return entries();
  };
  workspace.set("schedule:d:b", { doc: "d", block: "b", state: { due: 0 } });
  notifyStorage(["schedule:d:b"]);
  for (let i = 0; i < 100; i++) {
    assert.equal(add(at, "toolbar"), false);
    assert.equal(edit(at), "Edit flashcard");
  }
  assert.equal(scans, 1);
  workspace.set("schedule:d:b", null);
  notifyStorage(["schedule:d:b"]);
  assert.equal(edit(at), false);
  assert.equal(add(at, "toolbar"), "Hide selection on flashcard");
  assert.equal(scans, 2);
});

test("stale property changes preserve nested values, deletions and the draft", async (t) => {
  const { command, click, find, metadata, ui, current } = await fixture(
    t,
    "workbench",
  );
  metadata.set("Orbit", { rank: 1 });
  const newer = { rank: 2, planet: { rings: true } };
  await command("workbench.inspect");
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
  await command("workbench.inspect");
  ui.confirm = async () => {
    metadata.set("Orbit", false);
    return true;
  };
  await click("Delete");
  assert.equal(metadata.get("Orbit"), false);
  await command("workbench.inspect");
  await click("Edit");
  find((el) => el.tag === "input" && !el.readOnly).value = "true";
  current.activeDocId = "other";
  await click("Save property");
  assert.equal(metadata.get("Orbit"), false);
  assert.match(find((el) => el.role === "alert").textContent, /unavailable/);
});

test("a refused property change shows its message without a class name", async (t) => {
  const { command, click, find, doc, metadata } = await fixture(t, "workbench");
  metadata.set("Orbit", 1);
  await command("workbench.inspect");
  await click("Edit");
  doc.transact = () => {
    throw new PluginError("read_only", "Read-only document");
  };
  await click("Save property");
  assert.equal(
    find((el) => el.role === "alert").textContent,
    "Read-only document",
  );
});

test("what a person types is kept as a draft of the thing that it is for", async (t) => {
  const block = await fixture(t, "workbench");
  await block.command("workbench.properties");
  assert.equal(block.drafts.at(-1), "property:d:b:");
  block.metadata.set("Orbit", 1);
  await block.command("workbench.inspect");
  await block.click("Edit");
  assert.equal(block.drafts.at(-1), "property:d:b:Orbit");

  const card = await fixture(t, "flashcards");
  card.block.text = "";
  await card.command("flashcards.add");
  assert.equal(card.drafts.at(-1), "card:d:b");
  card.block.text = "Answer";
  card.workspace.set("deck", {
    "d:b": { doc: "d", block: "b", state: { due: "2026-01-01" } },
  });
  card.metadata.set("question", "Original");
  await card.command("flashcards.edit");
  await card.click("Edit question");
  assert.equal(card.drafts.at(-1), "question:d:b");
});

test("Trash updates the badge, queue and Manage without changing the saved deck", async (t) => {
  const { command, click, find, slots, metadata, workspace, setVisible } =
    await fixture(t, "flashcards");
  const card = { doc: "d", block: "b", state: { due: "2020-01-01" } };
  const deck = {
    "d:b": card,
    "gone:b": { ...card, doc: "gone" },
    "d:later": { ...card, block: "later", state: { due: "2100-01-01" } },
  };
  workspace.set("deck", structuredClone(deck));
  metadata.set("question", "Current question");
  const nav = new Element("div");
  slots.get("flashcards.due")(nav);
  const badge = () => nav.find((el) => el.className === "hsh-due").textContent;
  const text = (value) => find((el) => el.textContent === value);
  assert.equal(badge(), "1");
  await command("flashcards.review");
  await new Promise(setImmediate);
  assert.ok(text("1 of 1"));
  assert.ok(text("Current question"));
  setVisible("d", false);
  await new Promise(setImmediate);
  assert.equal(badge(), "");
  assert.equal(text("Current question"), undefined);
  assert.equal(text("Show answer"), undefined);
  await click("Manage");
  assert.ok(text("No matching cards"));
  assert.equal(text("Missing source"), undefined);
  const search = () => find((el) => el.type === "search");
  search().value = "current";
  search().oninput();
  setVisible("d", true);
  await new Promise(setImmediate);
  assert.equal(search().value, "current");
  assert.ok(text("Current question"));
  assert.equal(badge(), "1");
  await click("Review");
  await new Promise(setImmediate);
  assert.ok(text("1 of 1"));
  assert.deepEqual(workspace.get("deck"), deck);
});

test("a delayed review read cannot replace the restored card", async (t) => {
  const { command, find, slots, metadata, docs, workspace, setVisible } =
    await fixture(t, "flashcards");
  const card = { doc: "d", block: "b", state: { due: "2020-01-01" } };
  workspace.set("deck", { "d:b": card });
  metadata.set("question", "Current");
  slots.get("flashcards.due")(new Element("div"));
  const stale = Promise.withResolvers();
  const get = docs.get;
  docs.get = () => stale.promise;
  await command("flashcards.review");
  setVisible("d", false);
  docs.get = get;
  setVisible("d", true);
  await new Promise(setImmediate);
  assert.ok(find((el) => el.textContent === "Current"));
  stale.resolve({ block: () => undefined });
  await new Promise(setImmediate);
  assert.ok(find((el) => el.textContent === "Current"));
  assert.deepEqual(workspace.get("deck"), { "d:b": card });
});

test("trashing a note during confirmation cannot remove its schedule on restore", async (t) => {
  const { command, click, metadata, workspace, setVisible, ui } = await fixture(
    t,
    "flashcards",
  );
  const card = { doc: "d", block: "b", state: { due: "2020-01-01" } };
  workspace.set("deck", { "d:b": card });
  metadata.set("question", "Original");
  await command("flashcards.edit");
  ui.confirm = async () => {
    setVisible("d", false);
    setVisible("d", true);
    return true;
  };
  await click("Remove card");
  assert.deepEqual(workspace.get("deck"), { "d:b": card });
  assert.equal(metadata.get("question"), "Original");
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
  const { command, click, find, metadata, workspace, block, notices } =
    await fixture(t, "flashcards");
  const card = { doc: "d", block: "b", state: { due: "2026-01-01" } };
  const open = () => command("flashcards.edit");
  const edit = async () => {
    await click("Edit question");
    find((el) => el["aria-label"] === "Question").value = "Draft";
    find((el) => el.tag === "form").requestSubmit();
  };
  workspace.set("deck", { "d:b": card });
  metadata.set("question", "Original");
  await open();
  metadata.set("question", "Changed");
  await edit();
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
  assert.equal(notices.filter((msg) => msg.includes("Card changed")).length, 3);
  await open();
  await edit();
  assert.equal(metadata.get("question"), "Draft");
  await open();
  const other = { ...card, block: "other" };
  workspace.get("deck")["d:other"] = other;
  await click("Remove card");
  assert.deepEqual(workspace.get("deck"), { "d:b": card, "d:other": other });
  assert.equal(workspace.get("schedule:d:b"), null);
  assert.equal(workspace.has("schedule:d:other"), false);
  assert.equal(block.text, "Updated answer");
});

test("a question stays in its field, with the reason, when the card changed meanwhile", async (t) => {
  const { command, click, doc, drafts, find, metadata, workspace, ui } =
    await fixture(t, "flashcards");
  workspace.set("deck", {
    "d:b": { doc: "d", block: "b", state: { due: "2026-01-01" } },
  });
  metadata.set("question", "Original");
  const { openPanel } = ui;
  const titles = [];
  ui.openPanel = (title, mount, options) => {
    titles.push(title);
    let view;
    openPanel(
      title,
      (el, panel) => {
        el.close = () => {
          el.closed = true;
          const { dispose } = view;
          view = { dispose() {} };
          dispose();
        };
        return (view = mount(el, panel));
      },
      options,
    );
  };
  const field = () => find((el) => el["aria-label"] === "Question");
  const dialog = () => find((el) => el.tag === "dialog");
  const why = () => find((el) => el.role === "alert").textContent;
  const submit = () => find((el) => el.tag === "form").requestSubmit();

  await command("flashcards.edit");
  await click("Edit question");
  assert.equal(drafts.at(-1), "question:d:b");
  field().value = "Mine";
  metadata.set("question", "Theirs");
  submit();
  assert.equal(metadata.get("question"), "Theirs");
  assert.equal(field().value, "Mine");
  assert.match(why(), /changed or removed elsewhere/);
  assert.equal(dialog().closed, undefined);

  // Leaving it shows the card as it is now, where the draft can be saved.
  dialog().close();
  await new Promise(setImmediate);
  assert.deepEqual(titles, ["Flashcard", "Edit question", "Flashcard"]);
  assert(find((el) => el.textContent === "Theirs"));
  await click("Edit question");
  field().value = "Mine";
  doc.canWrite = false;
  submit();
  assert.match(why(), /only read this note/);
  assert.equal(field().value, "Mine");
  doc.canWrite = true;
  const { transact } = doc;
  doc.transact = () => {
    throw Error("no");
  };
  t.mock.method(console, "warn", () => {});
  submit();
  assert.match(why(), /could not be saved/);
  assert.equal(field().value, "Mine");
  doc.transact = transact;
  const last = dialog();
  submit();
  assert.equal(metadata.get("question"), "Mine");
  assert.equal(last.closed, true);
  assert.equal(titles.length, 4, "nothing opens after a save");
});

test("a PDF dialog protects the selected highlight and merges unrelated edits", async (t) => {
  const { click, slots, metadata, block, doc, drafts, find } = await fixture(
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
    slots.get("annotations.layer")(root, { blobId: "pdf", page: 0 });
    await new Promise(setImmediate);
    root.find((el) => el.title === "Original").onclick();
  };
  const submit = () => {
    find((el) => el.tag === "textarea").value = "Draft";
    find((el) => el.tag === "form").requestSubmit();
  };
  metadata.set("page:0", [original]);
  await mount();
  const details = find((el) => el.tag === "dialog");
  await click("Edit note");
  const input = find((el) => el.tag === "dialog");
  assert.equal(find((el) => el.tag === "textarea").value, original.note);
  assert.equal(drafts.at(-1), "highlight:d:b:mark");
  await click("Cancel");
  assert.equal(input.closed, true);
  assert.equal(details.closed, undefined);
  assert.deepEqual(metadata.get("page:0"), [original]);
  await mount();
  await click("Edit note");
  metadata.set("page:0", [changed]);
  submit();
  assert.deepEqual(metadata.get("page:0"), [changed]);
  assert.equal(find((el) => el.tag === "textarea").value, "Draft");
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
  find((el) => el.title === "Green").onclick();
  submit();
  assert.deepEqual(metadata.get("page:0"), [other, original]);
  const key = [...metadata.keys()].find((key) => key.startsWith("highlight:"));
  assert.deepEqual(metadata.get(key).mark, {
    ...original,
    note: "Draft",
    color: "Green",
  });
  metadata.delete(key);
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
