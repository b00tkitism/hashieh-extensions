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
  const badge = {};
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
    env: { supports: () => false },
    log: Object.fromEntries(
      ["warn", "error"].map((level) => [level, (...args) => errors.push(args)]),
    ),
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
        entries: () => ({ ...deck }),
        onDidChange: () => disposable,
        whenSynced: async () => {},
      },
      device: { set() {}, delete() {}, entries: () => ({}) },
    },
    docs: {
      list: () => ["note"],
      title: () => (note.refused ? undefined : "Note"),
      onDidChangeActive: () => disposable,
      onDidChange(_, fn) {
        listeners.add(fn);
        return { dispose: () => listeners.delete(fn) };
      },
      get: async () => {
        if (note.refused) {
          throw Object.assign(new Error("No access"), {
            code: "permission_denied",
          });
        }
        return {
          id: "note",
          get ready() {
            return note.ready;
          },
          get canWrite() {
            return note.canWrite;
          },
          transact(change) {
            if (note.refuses) {
              throw new Error("Read-only document");
            }
            change();
          },
          blocks: () => (note.block ? [note.block] : []),
          block: (id) => (note.block?.id === id ? note.block : undefined),
          parent: () => undefined,
          textRuns: () => [],
          records: () => ({
            get: (key) => note.records[key],
            set: (key, value) => (note.records[key] = value),
            delete: (key) => delete note.records[key],
            entries: () => note.records,
          }),
          whenSynced: async () => {},
          watchSync: () => disposable,
          onDidChange(fn) {
            listeners.add(fn);
            return { dispose: () => listeners.delete(fn) };
          },
          onDidChangeWritable: () => disposable,
        };
      },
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
      slots: {
        register: (_, mount) => mount((badge.el = new Element("div"))),
      },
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
    badge,
    run: (id) => commands.get(id)(),
    emit: (kind = "content", added = ["one"]) =>
      [...listeners].forEach((fn) =>
        fn({ docId: "note", kind, added, changed: [], removed: [] }),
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

test("a card without a question is not shown, and comes back with it", async (t) => {
  const { panels, errors, note, badge, run, emit } = fixture(t);
  const count = () =>
    badge.el.find(({ className }) => className === "hsh-due").textContent;
  const open = async (id) => {
    panels.length = 0;
    run(id);
    await settle();
    return panels[0].el.textContent;
  };
  note.ready = true;
  // Without the line, without the question, and without a text.
  for (const [block, records] of [
    [undefined, {}],
    [paris, {}],
    [{ ...paris, text: " " }, { question: "Capital of France?" }],
  ]) {
    Object.assign(note, { block, records });
    emit();
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.equal(count(), "");
    const list = await open("flashcards.manage");
    assert.match(list, /No matching cards.*1 card without a question is not/);
    assert.doesNotMatch(await open("flashcards.review"), /Skipped|France/);
  }
  Object.assign(note, { block: paris });
  emit();
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.equal(count(), "1");
  const list = await open("flashcards.manage");
  assert.match(list, /Capital of France\?/);
  assert.doesNotMatch(list, /without a question/);
  assert.match(await open("flashcards.review"), /Capital of France\?/);
  assert.deepEqual(errors, []);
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
  await run("flashcards.add");
  const { el } = panels.at(-1);
  el.find(({ tag }) => tag === "input").value = "Typed while it was allowed?";
  note.canWrite = false;
  el.button("Save card").onclick();
  await settle();
  assert.match(alerts.at(-1), /only read this note/);
  // What was typed is still there.
  assert(panels.some((panel) => panel.el === el));
  untouched();
  note.canWrite = true;
  await save();
  assert.equal(note.records.question, "Capital of France?");
  assert.deepEqual(Object.keys(deck), [...saved, "schedule:note:two"]);
  assert.deepEqual(errors, []);
});

const paris = {
  id: "one",
  text: "Paris",
  flavour: "affine:paragraph",
  children: [],
  props: {},
};

test("cards of a note without access are not counted, and the review says why", async (t) => {
  const { panels, errors, note, badge, run, emit } = fixture(t);
  await settle();
  const count = () =>
    badge.el.find(({ className }) => className === "hsh-due").textContent;
  note.ready = true;
  note.block = paris;
  note.records = { question: "Capital of France?" };
  assert.equal(count(), "1");
  run("flashcards.document");
  await settle();
  const text = () => panels[0].el.textContent;
  assert.match(text(), /Capital of France\?/);

  note.refused = true;
  emit("access", []);
  await settle();
  assert.equal(count(), "");
  assert.match(text(), /no longer have access to this note/);
  assert.doesNotMatch(text(), /Capital/);

  note.refused = false;
  emit("access", []);
  await settle();
  assert.equal(count(), "1");
  assert.match(text(), /Capital of France\?/);
  assert.deepEqual(errors, []);
});

test("a note that turns out to be refused does not empty the review", async (t) => {
  const { panels, errors, note, badge, run } = fixture(t);
  await settle();
  note.refused = true;
  run("flashcards.review");
  await settle();
  assert.match(panels[0].el.textContent, /Make a card while writing/);
  assert.equal(
    badge.el.find(({ className }) => className === "hsh-due").textContent,
    "",
  );
  assert.deepEqual(errors, []);
});

test("of two cards from one line the user keeps one, and sees what goes", async (t) => {
  const { panels, note, deck, run } = fixture(t);
  note.ready = true;
  note.block = paris;
  const card = { doc: "note", block: "one", created: "2026-01-01" };
  note.records = {
    question: "Of Anna?",
    "card:a": { ...card, question: "Of Anna?" },
    "card:b": { ...card, question: "Of Ben?" },
  };
  deck["schedule:note:one"].created = card.created;
  const open = async () => {
    run("flashcards.manage");
    await settle();
    panels.at(-1).el.button("Of ").onclick();
    await settle();
    return panels.at(-1).el;
  };
  const kept = () =>
    Object.keys(note.records).filter((name) => name.startsWith("card:"));
  const before = { ...note.records };
  for (const [asks, name] of [
    ["Of Ben?", "card:b"],
    ["Of Anna?", "card:a"],
  ]) {
    note.records = { ...before };
    panels.length = 0;
    const el = await open();
    assert.match(el.textContent, /the other is removed.*Undo/);
    assert.doesNotMatch(el.textContent, /mine/);
    // Every question stands in a row with the button that keeps it.
    assert.match(
      el.textContent,
      /Of Anna\? Keep this one +Of Ben\? Keep this one/,
    );
    const row = el.children.find(
      ({ textContent }) => textContent === `${asks} Keep this one`,
    );
    assert.deepEqual(kept(), ["card:a", "card:b"]);
    row.button("Keep this one").onclick();
    await settle();
    assert.equal(note.records.question, asks);
    assert.deepEqual(kept(), [name]);
  }
  panels.length = 0;
  const el = await open();
  assert.doesNotMatch(el.textContent, /Keep this one/);
});
