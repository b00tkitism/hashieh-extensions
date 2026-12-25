import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cards,
  device as open,
  meet,
  sendNote,
  sendRoot,
  settle,
  text,
} from "./flashcards-fixture.mjs";

const key = "note:line";
const cloze = (word) => {
  const gap = { text: word, offset: text.indexOf(word) };
  return { question: cards.mask(text, gap), cloze: gap };
};

function device() {
  const me = open();
  const { note } = me.notes;
  note.write("line", text);
  return {
    ...me,
    note,
    doc: note.doc,
    question: () => note.doc.records("line").get("question"),
    content: () => cards.content(note.doc, note.doc.block("line")),
  };
}

test("a question without its card gets it back, with its first date", () => {
  const ben = device();
  ben.make({ question: "Capital of France?" });
  const { created } = ben.card();

  // Only the note was saved before the browser was closed.
  const anna = device();
  sendNote(ben, anna);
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

test("a copy of a line is no card, and neither is a question of an older version", () => {
  const ben = device();
  ben.make({ question: "Capital of France?" });
  ben.note.paste("copy", ben.note.copy("line"));
  ben.note.write("old", text);
  ben.doc.records("old").set("question", "Old?");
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
    const [anna, ben] = [device(), device()];
    anna.make(first);
    ben.make(second);
    const wanted = [anna, ben].map(({ content }) => content());
    meet(anna, ben);
    assert.deepEqual(anna.content(), ben.content());
    const winner = wanted.findIndex(
      ({ question }) => question === anna.content().question,
    );
    assert.deepEqual(anna.content(), wanted[winner]);

    const records = anna.doc.records("line");
    const [other, ...rest] = cards.otherQuestions(records);
    assert.equal(rest.length, 0);
    anna.doc.transact(() => cards.showQuestion(records, other.card));
    meet(anna, ben);
    assert.deepEqual(ben.content(), wanted[1 - winner]);
    assert.equal(cards.otherQuestions(ben.doc.records("line")).length, 1);

    ben.doc.transact(() => cards.clearQuestion(ben.doc.records("line")));
    assert.deepEqual(ben.doc.records("line").entries(), {});
  }
});

test("a question that an older version changed is shown as it is there", () => {
  const ben = device();
  ben.make(cloze("Paris"));
  const records = ben.doc.records("line");
  records.set("question", "Which city?");
  records.delete("cloze");
  assert.equal(ben.content().question, "Which city?");
  assert.equal(ben.content().answer, text);
});

test("the other question can be forgotten", () => {
  const [anna, ben] = [device(), device()];
  anna.make(cloze("Paris"));
  ben.make({ question: "Which city?" });
  meet(anna, ben);
  const wanted = anna.content();
  anna.doc.transact(() => cards.keepShown(anna.doc.records("line")));
  meet(anna, ben);
  for (const { doc, content } of [anna, ben]) {
    assert.deepEqual(content(), wanted);
    assert.deepEqual(cards.otherQuestions(doc.records("line")), []);
  }
});

test("losing access to an open note is not an error", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const ben = device();
  ben.follow();
  t.after(() => ben.leave());
  ben.make({ question: "Capital of France?" });
  const read = t.mock.method(ben.note.doc, "blocks", () => {
    throw Error("No access to this document");
  });
  ben.note.allow(false);
  read.mock.restore();
  t.mock.timers.tick(60_000);
  assert(ben.card());
});

test("an open note completes its cards after a while, and not without end", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const [anna, ben] = [device(), device()];
  [anna, ben].forEach((me) => me.follow());
  t.after(() => [anna, ben].forEach((me) => me.leave()));
  t.mock.timers.tick(1000);

  // Ben may only read the note now, so his question never gets through.
  ben.make({ question: "Capital of France?" });
  ben.note.allow(false);
  sendRoot(ben, anna);
  t.mock.timers.tick(60_000);
  assert(anna.card());
  assert.equal(anna.sorted().waiting, 1);

  // A version before 1.9 deletes the entry, and Ben may write again.
  ben.note.allow(true);
  let rounds = 0;
  for (; rounds < 20; rounds++) {
    anna.root.getMap("shared").set(`schedule:${key}`, null);
    sendRoot(anna, ben);
    t.mock.timers.tick(5000);
    if (!ben.card()) break;
    sendRoot(ben, anna);
  }
  assert(rounds <= 1, `${rounds} rounds`);
  sendNote(ben, anna);
  t.mock.timers.tick(4000);
  assert.equal(anna.card(), undefined, "the entry can still arrive");
  t.mock.timers.tick(1000);
  assert(anna.card());
  assert.equal(anna.content().question, "Capital of France?");
  assert.deepEqual([...anna.errors, ...ben.errors], []);
});

test("a card is announced once this device has both halves", async () => {
  const ben = device();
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
  const ben = device();
  ben.doc.whenSynced = () => new Promise(() => {});
  ben.make({ question: "Capital of France?" });
  const later = device();
  sendNote(ben, later);
  later.ctx.storage.device.set("saving:note", "w");
  later.ctx.storage.device.set("saving:other", "another workspace");
  await cards.finish(later.ctx, later.ws);
  assert(later.card());
  assert.deepEqual(later.ctx.storage.device.entries(), {
    "saving:other": "another workspace",
  });
});

test("a device without space says so, and closing the note does not", async () => {
  const ben = device();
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
