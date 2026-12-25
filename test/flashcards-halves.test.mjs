import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import * as Y from "yjs";

const { outputFiles } = await build({
  stdin: {
    contents: ["halves", "schedules", "content"]
      .map((name) => `export * from "./plugins/flashcards/${name}";`)
      .join("\n"),
    resolveDir: ".",
  },
  bundle: true,
  format: "esm",
  write: false,
});
const cards = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);

const text = "Paris is the capital of France.";
const key = "note:line";
const cloze = (word) => {
  const gap = { text: word, offset: text.indexOf(word) };
  return { question: cards.mask(text, gap), cloze: gap };
};

/** One person's device, with the two documents that a card is in. */
function device(name) {
  const [note, root, own] = [1, 2, 3].map(() => new Y.Doc());
  const store = (doc, map) => {
    const entries = doc.getMap(map);
    return {
      canWrite: true,
      get: (name) => entries.get(name),
      set: (name, value) => entries.set(name, structuredClone(value)),
      delete: (name) => entries.delete(name),
      entries: () => structuredClone(entries.toJSON()),
      onDidChange(fn) {
        const listener = ({ keysChanged }) => fn([...keysChanged]);
        entries.observe(listener);
        return { dispose: () => entries.unobserve(listener) };
      },
      whenSynced: async () => {},
    };
  };
  const listeners = { change: new Set(), writable: new Set(), sync: new Set() };
  const listen = (kind) => (fn) => {
    listeners[kind].add(fn);
    return { dispose: () => listeners[kind].delete(fn) };
  };
  const line = { id: "line", text, children: [] };
  const doc = {
    id: "note",
    ready: true,
    canWrite: true,
    lines: [line],
    blocks: () => doc.lines,
    block: (id) => doc.lines.find((block) => block.id === id),
    records: (id) => store(note, `ext:${id}`),
    transact: (fn) => note.transact(fn),
    whenSynced: async () => {},
    onDidChange: listen("change"),
    onDidChangeWritable: listen("writable"),
    watchSync(fn) {
      fn({ synced: doc.synced, removed: false });
      return listen("sync")(fn);
    },
    synced: true,
  };
  note.on("afterTransaction", ({ changedParentTypes }) => {
    if (changedParentTypes.size) {
      const event = { added: [], changed: ["line"], removed: [] };
      listeners.change.forEach((fn) => fn(event));
    }
  });
  const notices = [];
  const errors = [];
  const ctx = {
    storage: {
      workspace: store(root, "shared"),
      user: store(own, "own"),
      device: store(new Y.Doc(), "device"),
    },
    ui: { notify: (message) => notices.push(message) },
    log: { error: (error) => errors.push(error) },
    docs: { get: async () => doc },
  };
  const ws = { id: "w" };
  return {
    name,
    note,
    root,
    doc,
    ctx,
    ws,
    notices,
    errors,
    make: (question) =>
      cards.savePair(
        ctx,
        ws,
        doc,
        () =>
          cards.createCard(
            ctx,
            key,
            { doc: "note", block: "line", state: { due: new Date(0) } },
            (created) =>
              doc.transact(() =>
                cards.writeQuestion(doc, "line", question, created),
              ),
          ),
        "Card saved",
      ),
    /** The card as this person sees it. */
    card: () => cards.openDeck(ctx)[key],
    question: () => doc.records("line").get("question"),
    shown: () => cards.content(doc, line),
    allow(canWrite) {
      doc.canWrite = canWrite;
      listeners.writable.forEach((fn) => fn(canWrite));
    },
    sync(synced) {
      doc.synced = synced;
      listeners.sync.forEach((fn) => fn({ synced, removed: false }));
    },
  };
}

const send = (from, to) => Y.applyUpdate(to, Y.encodeStateAsUpdate(from));
function meet(...devices) {
  for (const half of ["note", "root"]) {
    for (const from of devices) {
      for (const to of devices) {
        send(from[half], to[half]);
      }
    }
  }
}

test("a question without its card gets it back, with its first date", () => {
  const ben = device("Ben");
  ben.make({ question: "Capital of France?" });
  const { created } = ben.card();

  // Only the note was saved before the browser was closed.
  const anna = device("Anna");
  send(ben.note, anna.note);
  cards.addEntries(anna.ctx, anna.doc, ["line"]);
  assert.equal(anna.card().created, created);
  assert.equal(anna.card().state.reps, 0);
  // Reviews from before count again, because it is the same card.
  const reviewed = { ...anna.card().state, reps: 2 };
  cards.saveReview(ben.ctx, key, ben.card(), reviewed);
  ben.root.getMap("shared").set(`schedule:${key}`, null);
  cards.addEntries(ben.ctx, ben.doc, ["line"]);
  assert.equal(ben.card().state.reps, 2);
});

test("a card without its question goes, unless the line or the sync is missing", () => {
  const ben = device("Ben");
  ben.make({ question: "Capital of France?" });
  const anna = device("Anna");
  send(ben.root, anna.root);
  // Undo can bring a removed line back.
  const { lines } = anna.doc;
  anna.doc.lines = [];
  cards.dropEntries(anna.ctx, anna.doc);
  assert(anna.card());
  anna.doc.lines = lines;
  anna.doc.canWrite = false;
  cards.dropEntries(anna.ctx, anna.doc);
  assert(anna.card());
  anna.doc.canWrite = true;
  cards.dropEntries(anna.ctx, anna.doc);
  assert.equal(anna.card(), undefined);

  // Nothing that Ben typed is lost. Once his note is sent, the card is back.
  send(anna.root, ben.root);
  assert.equal(ben.question(), "Capital of France?");
  send(ben.note, anna.note);
  cards.addEntries(anna.ctx, anna.doc, ["line"]);
  assert(anna.card());
});

test("a copy of a line is no card, and neither is a question of an older version", () => {
  const ben = device("Ben");
  ben.make({ question: "Capital of France?" });
  const { note } = ben;
  ben.doc.lines.push({ id: "copy", text, children: [] });
  note.getMap("ext:line").forEach((value, name) => {
    note.getMap("ext:copy").set(name, value);
  });
  ben.doc.lines.push({ id: "old", text, children: [] });
  note.getMap("ext:old").set("question", "Old?");
  cards.addEntries(ben.ctx, ben.doc, ["line", "copy", "old"]);
  assert.deepEqual(Object.keys(cards.openDeck(ben.ctx)), [key]);
});

test("two cards from one line are not mixed, and both questions are kept", () => {
  for (const [first, second] of [
    [cloze("Paris"), { question: "Which city?" }],
    [{ question: "Which city?" }, cloze("France")],
    [cloze("Paris"), cloze("France")],
    [
      { question: "Q?", answer: "Written answer", answerSource: text },
      { question: "Which city?", children: true, prompt: "Which city?" },
    ],
  ]) {
    const [anna, ben] = [device("Anna"), device("Ben")];
    anna.make(first);
    ben.make(second);
    const wanted = [anna, ben].map(({ shown }) => shown());
    meet(anna, ben);
    assert.deepEqual(anna.shown(), ben.shown());
    const winner = wanted.findIndex(
      ({ question }) => question === anna.shown().question,
    );
    assert.deepEqual(anna.shown(), wanted[winner]);

    const records = anna.doc.records("line");
    const [other, ...rest] = cards.otherQuestions(records);
    assert.equal(rest.length, 0);
    anna.doc.transact(() => cards.showQuestion(records, other.card));
    meet(anna, ben);
    assert.deepEqual(ben.shown(), wanted[1 - winner]);
    assert.equal(cards.otherQuestions(ben.doc.records("line")).length, 1);

    ben.doc.transact(() => cards.clearQuestion(ben.doc.records("line")));
    assert.deepEqual(ben.doc.records("line").entries(), {});
  }
});

test("a question that an older version changed is shown as it is there", () => {
  const ben = device("Ben");
  ben.make(cloze("Paris"));
  const records = ben.doc.records("line");
  records.set("question", "Which city?");
  records.delete("cloze");
  assert.equal(ben.shown().question, "Which city?");
  assert.equal(ben.shown().answer, text);
});

const settle = () => new Promise(setImmediate);

test("an open note puts halves right after a while, and not without end", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const [anna, ben] = [device("Anna"), device("Ben")];
  const watching = [anna, ben].map(({ ctx, doc }) => cards.keepWhole(ctx, doc));
  t.after(() => watching.forEach((one) => one.dispose()));
  t.mock.timers.tick(1000);

  // Ben made it offline and may only read the note now.
  ben.make({ question: "Capital of France?" });
  ben.allow(false);
  send(ben.root, anna.root);
  t.mock.timers.tick(4000);
  assert(anna.card(), "the question can still arrive");
  anna.sync(false);
  t.mock.timers.tick(10_000);
  assert(anna.card(), "Anna is offline herself");
  anna.sync(true);
  t.mock.timers.tick(5000);
  assert.equal(anna.card(), undefined);
  send(anna.root, ben.root);
  t.mock.timers.tick(10_000);
  assert.equal(ben.card(), undefined);

  // He may write again, although his note never gets through.
  ben.allow(true);
  let rounds = 0;
  for (; rounds < 20; rounds++) {
    t.mock.timers.tick(5000);
    if (!ben.card()) break;
    send(ben.root, anna.root);
    t.mock.timers.tick(5000);
    send(anna.root, ben.root);
  }
  assert(rounds <= 1, `${rounds} rounds`);
  send(ben.note, anna.note);
  t.mock.timers.tick(5000);
  assert(anna.card());
  assert.equal(anna.shown().question, "Capital of France?");

  // Undo takes the question away, and Redo brings it back, as often as wanted.
  const entries = anna.doc.records("line").entries();
  for (let i = 0; i < 3; i++) {
    anna.doc.transact(() => cards.clearQuestion(anna.doc.records("line")));
    t.mock.timers.tick(5000);
    assert.equal(anna.card(), undefined);
    anna.doc.transact(() => {
      for (const [name, value] of Object.entries(entries)) {
        anna.doc.records("line").set(name, value);
      }
    });
    t.mock.timers.tick(5000);
    assert(anna.card());
  }
  assert.deepEqual([...anna.errors, ...ben.errors], []);
});

test("a card is announced once this device has both halves", async () => {
  const ben = device("Ben");
  const stored = Promise.withResolvers();
  ben.doc.whenSynced = () => stored.promise;
  ben.make({ question: "Capital of France?" });
  await settle();
  assert.deepEqual(ben.notices, []);
  assert.deepEqual(ben.ctx.storage.device.entries(), { "saving:note": "w" });
  stored.resolve();
  await settle();
  assert.deepEqual(ben.notices, ["Card saved"]);
  assert.deepEqual(ben.ctx.storage.device.entries(), {});
});

test("a card whose browser was closed is completed at the next start", async () => {
  const ben = device("Ben");
  ben.doc.whenSynced = () => new Promise(() => {});
  ben.make({ question: "Capital of France?" });
  const later = device("Ben");
  send(ben.note, later.note);
  later.ctx.storage.device.set("saving:note", "w");
  later.ctx.storage.device.set("saving:other", "another workspace");
  await cards.finish(later.ctx, later.ws);
  assert(later.card());
  assert.deepEqual(later.ctx.storage.device.entries(), {
    "saving:other": "another workspace",
  });
});

test("a device without space says so, and closing the note does not", async () => {
  const ben = device("Ben");
  ben.doc.whenSynced = async () => {
    throw new Error("Storage is full");
  };
  ben.make({ question: "One?" });
  await settle();
  assert.match(ben.notices.pop(), /not on this device yet: Storage is full/);
  ben.doc.whenSynced = async () => {
    throw new DOMException("closed", "AbortError");
  };
  ben.make({ question: "Two?" });
  await settle();
  assert.deepEqual(ben.notices, []);
});
