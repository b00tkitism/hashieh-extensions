import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

// As much of the DOM as a list and a dialog without layout need.
class Element {
  constructor(tag) {
    Object.assign(this, {
      tag,
      children: [],
      style: {},
      dataset: {},
      className: "",
    });
  }
  set textContent(value) {
    this.children = value === "" ? [] : [String(value)];
  }
  get textContent() {
    return this.children
      .map((child) => (typeof child === "string" ? child : child.textContent))
      .join(" ");
  }
  append(...items) {
    this.children.push(...items);
  }
  prepend(...items) {
    this.children.unshift(...items);
  }
  replaceChildren(...items) {
    this.children = items;
  }
  find(test) {
    for (const child of this.children) {
      const found =
        child instanceof Element && (test(child) ? child : child.find(test));
      if (found) {
        return found;
      }
    }
    return undefined;
  }
  button(label) {
    return this.find(
      ({ tag, textContent }) => tag === "button" && textContent.includes(label),
    );
  }
  setAttribute() {}
  removeAttribute() {}
  querySelector() {
    return null;
  }
  querySelectorAll() {
    return [];
  }
  addEventListener(type, fn) {
    this[`on${type}`] = fn;
  }
}
globalThis.document = {
  createElement: (tag) => new Element(tag),
  createElementNS: (_, tag) => new Element(tag),
};

const { outputFiles } = await build({
  entryPoints: ["plugins/flashcards/renderer.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const { activate } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);
const settle = () => new Promise(setImmediate);

function fixture(t) {
  const disposable = { dispose() {} };
  const commands = new Map();
  const listeners = new Set();
  const panels = [];
  const errors = [];
  const notices = [];
  const note = { ready: false, block: undefined, records: {}, canWrite: true };
  const shared = { canWrite: true };
  const ws = { id: "w", activeDocId: "note" };
  const deck = {
    "schedule:note:one": {
      doc: "note",
      block: "one",
      state: { due: "2026-01-01T00:00:00.000Z" },
    },
  };
  const cleanups = [];
  const dispose = (panel) => {
    if (panels.includes(panel)) {
      panels.splice(panels.indexOf(panel), 1);
      panel.view.dispose();
    }
  };
  activate({
    signal: new AbortController().signal,
    log: { error: (error) => errors.push(error) },
    onDispose: (fn) => cleanups.push(fn),
    commands: {
      register: (id, fn) => commands.set(id, fn),
      present: () => disposable,
    },
    workspaces: {
      current: ws,
      onDidOpen: () => disposable,
      onDidClose: () => disposable,
    },
    storage: {
      workspace: {
        get canWrite() {
          return shared.canWrite;
        },
        get: (key) => deck[key],
        set(key, value) {
          if (!shared.canWrite) {
            throw new Error("Read-only workspace");
          }
          deck[key] = value;
        },
        delete: (key) => delete deck[key],
        entries: () => deck,
        onDidChange: () => disposable,
      },
    },
    docs: {
      list: () => ["note"],
      onDidChangeActive: () => disposable,
      onDidChange(_, fn) {
        listeners.add(fn);
        return { dispose: () => listeners.delete(fn) };
      },
      get: async () => ({
        id: "note",
        ready: note.ready,
        get canWrite() {
          return note.canWrite;
        },
        transact(change) {
          if (note.refuses) {
            throw new Error("Read-only document");
          }
          change();
        },
        block: () => note.block,
        parent: () => undefined,
        textRuns: () => [],
        records: () => ({
          get: (key) => note.records[key],
          set: (key, value) => (note.records[key] = value),
          entries: () => note.records,
        }),
      }),
    },
    selection: {
      get: () => ({
        workspace: "w",
        doc: "note",
        id: "two",
        offset: -1,
        selected: "",
      }),
    },
    ui: {
      notify: (text) => notices.push(text),
      injectStyle() {},
      registerBlockMarkers: () => ({ set() {} }),
      slots: { register() {} },
      controls: Object.fromEntries(
        ["field", "textarea"].map((kind) => [
          kind,
          () =>
            Object.assign(new Element(kind === "field" ? "input" : kind), {
              value: "",
            }),
        ]),
      ),
      dismiss: (el) => dispose(panels.find((panel) => panel.el === el)),
      openPanel(title, mount) {
        const panel = { title, el: new Element("div") };
        panel.view = mount(panel.el, {
          close: () => dispose(panel),
          onKeyDown() {},
        });
        panels.push(panel);
      },
    },
  });
  t.after(() => cleanups.forEach((fn) => fn()));
  return {
    panels,
    errors,
    note,
    deck,
    shared,
    notices,
    run: (id) => commands.get(id)(),
    emit: () =>
      [...listeners].forEach((fn) =>
        fn({ docId: "note", added: ["one"], changed: [], removed: [] }),
      ),
  };
}

test("a card whose note has not arrived is kept, and shows up when it does", async (t) => {
  const { panels, errors, note, run, emit } = fixture(t);
  run("flashcards.manage");
  await settle();
  const row = panels[0].el.button("Not downloaded yet");
  assert(row, panels[0].el.textContent);
  row.onclick();
  await settle();
  const text = () => panels[0].el.textContent;
  assert.match(text(), /Not downloaded yet/);
  assert.doesNotMatch(text(), /removed/);
  assert.equal(panels[0].el.button("Remove card"), undefined);

  note.ready = true;
  note.block = {
    id: "one",
    text: "Paris",
    flavour: "affine:paragraph",
    children: [],
    props: {},
  };
  note.records = { question: "Capital of France?" };
  emit();
  await settle();
  assert.equal(panels.length, 1);
  assert.match(text(), /Capital of France\?/);
  assert(panels[0].el.button("Remove card"));
  assert.deepEqual(errors, []);
});

test("a card whose block is gone can be removed", async (t) => {
  const { panels, note, run } = fixture(t);
  note.ready = true;
  run("flashcards.manage");
  await settle();
  panels[0].el.button("Missing source").onclick();
  await settle();
  assert.match(panels[0].el.textContent, /Source block removed/);
  assert(panels[0].el.button("Remove card"));
});

test("a new card is refused before the note changes, or saved with its question", async (t) => {
  const { panels, errors, note, deck, shared, notices, run } = fixture(t);
  note.block = {
    id: "two",
    text: "Paris",
    flavour: "affine:paragraph",
    children: [],
    props: {},
  };
  const saved = Object.keys(deck);
  const untouched = () => {
    assert.deepEqual(note.records, {});
    assert.deepEqual(Object.keys(deck), saved);
  };
  shared.canWrite = false;
  await run("flashcards.add");
  assert.match(notices.pop(), /only read this workspace/);
  shared.canWrite = true;
  note.canWrite = false;
  await run("flashcards.add");
  assert.match(notices.pop(), /only read this note/);
  assert.equal(panels.length, 0);
  untouched();

  // The right can go while the question is being written.
  note.canWrite = true;
  const save = async () => {
    await run("flashcards.add");
    const { el } = panels.at(-1);
    el.find(({ tag }) => tag === "input").value = "Capital of France?";
    el.button("Save card").onclick();
    await settle();
  };
  const alerts = [];
  globalThis.alert = (text) => alerts.push(text);
  t.after(() => delete globalThis.alert);
  note.refuses = true;
  await save();
  assert.deepEqual(alerts, ["Read-only document"]);
  untouched();
  note.refuses = false;
  await save();
  assert.equal(note.records.question, "Capital of France?");
  assert.deepEqual(Object.keys(deck), [...saved, "schedule:note:two"]);
  assert.deepEqual(errors, []);
});
