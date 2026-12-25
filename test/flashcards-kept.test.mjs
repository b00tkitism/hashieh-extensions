import assert from "node:assert/strict";
import { test } from "node:test";
import { cards, device, meet, settle, text } from "./flashcards-fixture.mjs";

const key = "note:line";
const question = "Capital of France?";
const state = { due: "2027-01-01T00:00:00.000Z", reps: 7 };
const day = 86_400_000;

// A card as each version saves it, with 7 reviews.
const versions = {
  V11(me) {
    me.notes.note.state.getMap("ext:line").set("question", question);
    me.root
      .getMap("shared")
      .set(`schedule:${key}`, { doc: "note", block: "line", state });
  },
  "1.8.0"(me) {
    me.notes.note.state.getMap("ext:line").set("question", question);
    const created = new Date(Date.now() - 2 * day).toISOString();
    me.root.getMap("shared").set(`schedule:${key}`, {
      doc: "note",
      block: "line",
      state: { ...state, reps: 0 },
      created,
    });
    const at = new Date(Date.now() - day).toISOString();
    me.own.getMap("own").set(`review:${key}`, { state, at });
  },
  "1.9.0"(me) {
    me.make({ question });
    me.review();
  },
};
versions["V11, edited with 1.9"] = (me) => {
  versions.V11(me);
  const { doc } = me.notes.note;
  doc.transact(() =>
    cards.writeQuestion(doc, "line", { question }, me.card().created ?? ""),
  );
};

/** Runs for every version, and again with a reload after each step. */
function forAll(name, run) {
  for (const [version, make] of Object.entries(versions)) {
    for (const reloads of [false, true]) {
      const title = `${name}: ${version}${reloads ? ", with reloads" : ""}`;
      test(title, async (t) => {
        t.mock.timers.enable({
          apis: ["setTimeout", "Date"],
          now: Date.parse("2026-06-01"),
        });
        let me = device(["note", "other"]);
        me.notes.note.write("line", text);
        make(me);
        const open = () => ["note", "other"].forEach((id) => me.follow(id));
        const wait = async () => {
          // Changes are taken up at once, or after 5 seconds.
          for (let i = 0; i < 4; i++) {
            await settle();
            t.mock.timers.tick(3000);
          }
          await settle();
        };
        open();
        await wait();
        t.after(() => me.leave());
        await run({
          get me() {
            return me;
          },
          /** The one card is in this line, or in none. */
          async expect(line, { reload = reloads, reps = 7, waiting } = {}) {
            await wait();
            const wanted = line ? [[line, question, reps]] : [];
            assert.deepEqual(me.shown(), wanted);
            assert.equal(me.sorted().waiting, waiting ?? (line ? 0 : 1));
            if (reload) {
              me = me.reload();
              open();
              await wait();
              assert.deepEqual(me.shown(), wanted, "after a reload");
            }
            assert.deepEqual(me.errors, []);
          },
        });
      });
    }
  }
}

forAll("page history, back and forth", async (t) => {
  const { note } = t.me.notes;
  const before = [["line", { text, records: {} }]];
  const later = note.version();
  for (let i = 0; i < 3; i++) {
    t.me.notes.note.restore(before);
    await t.expect();
    t.me.notes.note.restore(later);
    await t.expect(key);
  }
  t.me.notes.note.restore([]);
  await t.expect();
  t.me.notes.note.restore(later);
  await t.expect(key);
});

forAll("another card on the line in between", async (t) => {
  const later = t.me.notes.note.version();
  t.me.notes.note.restore([["line", { text, records: {} }]]);
  await t.expect();
  t.me.make({ question: "Which city?" });
  const second = t.me.notes.note.version();
  t.me.review(key, 2);
  assert.deepEqual(t.me.shown(), [[key, "Which city?", 2]]);
  for (let i = 0; i < 2; i++) {
    t.me.notes.note.restore(later);
    await t.expect(key);
    t.me.review(key, 7);
    t.me.notes.note.restore(second);
    await settle();
    await settle();
  }
  t.me.notes.note.restore(later);
  await t.expect(key);
});

forAll("trash and restore", async (t) => {
  const { listed } = t.me;
  listed.delete("note");
  assert.deepEqual(t.me.shown(), []);
  assert.equal(t.me.sorted().waiting, 0);
  listed.add("note");
  await t.expect(key);
});

forAll("the line becomes a list and a heading", async (t) => {
  t.me.notes.note.convert("line", "list");
  await t.expect("note:list");
  t.me.notes.note.convert("list", "heading");
  await t.expect("note:heading");
});

forAll("two conversions at once", async (t) => {
  t.me.notes.note.convert("line", "list");
  t.me.notes.note.convert("list", "heading");
  await t.expect("note:heading");
});

forAll("Undo and Redo of a conversion", async (t) => {
  const { note } = t.me.notes;
  note.convert("line", "list");
  await t.expect("note:list", { reload: false });
  t.me.review("note:list", 9);
  for (let i = 0; i < 2; i++) {
    note.undo();
    await t.expect(key, { reload: false, reps: 9 });
    note.redo();
    await t.expect("note:list", { reload: false, reps: 9 });
  }
  await t.expect("note:list", { reps: 9 });
});

for (const target of ["note", "other"]) {
  forAll(`cut and paste into ${target}`, async (t) => {
    const taken = t.me.notes.note.cut("line");
    await t.expect();
    t.me.notes[target].paste("new", taken);
    await t.expect(`${target}:new`);
    // The same again makes a copy, which is no card.
    t.me.notes[target].paste("copy", taken);
    await t.expect(`${target}:new`);
  });

  forAll(`Undo and Redo of cut and paste into ${target}`, async (t) => {
    const { note } = t.me.notes;
    const into = t.me.notes[target];
    into.paste("new", note.cut("line"));
    await t.expect(`${target}:new`, { reload: false });
    t.me.review(`${target}:new`, 9);
    const reps = { reload: false, reps: 9 };
    for (let i = 0; i < 2; i++) {
      into.undo();
      await t.expect(undefined, reps);
      note.undo();
      await t.expect(key, reps);
      note.redo();
      await t.expect(undefined, reps);
      into.redo();
      await t.expect(`${target}:new`, reps);
    }
    await t.expect(`${target}:new`, { reps: 9 });
  });
}

forAll("only the text is cut, and pasted on an empty line", async (t) => {
  const { note } = t.me.notes;
  const taken = note.copy("line");
  note.write("line", "");
  await t.expect();
  t.me.notes.note.paste("new", taken);
  await t.expect("note:new");
});

forAll("a line that is there twice after Undo is one card", async (t) => {
  const { note, other } = t.me.notes;
  other.paste("new", note.cut("line"));
  await t.expect("other:new", { reload: false });
  note.undo();
  await t.expect("other:new");
  assert.equal(t.me.sorted("note").cards.length, 1);
});

forAll("Remove card, with Undo and Redo", async (t) => {
  const { note } = t.me.notes;
  t.me.removeCard();
  await t.expect(undefined, { reload: false, waiting: 0 });
  for (let i = 0; i < 3; i++) {
    note.undo();
    await t.expect(key, { reload: false });
    note.redo();
    await t.expect(undefined, { reload: false });
  }
  note.undo();
  await t.expect(key);
});

forAll("Remove card after a move leaves copies alone", async (t) => {
  t.me.notes.note.convert("line", "list");
  await t.expect("note:list");
  t.me.notes.other.paste("copy", t.me.notes.note.copy("list"));
  await t.expect("note:list");
  t.me.removeCard("list");
  await t.expect();
});

test("a question that comes long after its card completes it", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const make of Object.values(versions)) {
    const [anna, ben] = [device(), device()];
    ben.notes.note.write("line", text);
    meet(anna, ben);
    const before = ben.notes.note.version();
    make(ben);
    const after = ben.notes.note.version();
    ben.notes.note.restore(before);
    meet(anna, ben);
    anna.follow();
    for (let i = 0; i < 5; i++) {
      t.mock.timers.tick(5000);
      await settle();
    }
    assert.deepEqual(anna.shown(), []);
    ben.notes.note.restore(after);
    meet(anna, ben);
    t.mock.timers.tick(5000);
    await settle();
    assert.deepEqual(anna.shown().length, 1);
    assert.equal(ben.card().state.reps, 7);
    anna.leave();
  }
});

test("other members keep what they learned when a card moves", async () => {
  const [anna, ben] = [device(), device()];
  anna.notes.note.write("line", text);
  anna.make({ question });
  meet(anna, ben);
  ben.review(key, 4);
  anna.review(key, 2);
  anna.follow();
  anna.notes.note.convert("line", "list");
  await settle();
  meet(anna, ben);
  assert.deepEqual(anna.shown(), [["note:list", question, 2]]);
  assert.deepEqual(ben.shown(), [["note:list", question, 4]]);
  anna.leave();
});

test("without personal storage the learning goes along too", async () => {
  const me = device();
  me.ctx.storage.user = undefined;
  me.notes.note.write("line", text);
  me.make({ question });
  me.review(key, 3);
  me.follow();
  me.notes.note.convert("line", "list");
  await settle();
  me.review("note:list", 5);
  me.notes.note.undo();
  await settle();
  assert.deepEqual(me.shown(), [[key, question, 5]]);
  me.leave();
});

test("only notes that changed are read to count their cards", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let me = device(["note", "other", "third"]);
  for (const id of ["note", "other"]) {
    me.notes[id].write("line", text);
    me.make({ question }, "line", id);
  }
  let end;
  const start = () => {
    end = new AbortController();
    const lines = cards.watchLines(me.ctx, me.ws, end.signal, () => {});
    lines.follow(cards.openDeck(me.ctx));
    return lines;
  };
  const wait = async () => {
    t.mock.timers.tick(1000);
    await settle();
    await settle();
  };
  const card = { doc: "note", block: "line" };
  const lines = start();
  assert.equal(lines.isAsked(card), undefined);
  await wait();
  assert.equal(lines.isAsked(card), true);
  assert.deepEqual(me.reads, ["note", "other"]);
  me.notes.note.write("line", "");
  lines.changed("note");
  await wait();
  assert.equal(lines.isAsked(card), false);
  assert.deepEqual(me.reads, ["note", "other", "note"]);
  end.abort();

  me = me.reload();
  me.notes.other.remove("line");
  const again = start();
  assert.equal(again.isAsked(card), false);
  await wait();
  assert.equal(again.isAsked({ ...card, doc: "other" }), false);
  assert.deepEqual(me.reads, ["other"]);
  // What is not on this device is unknown, and not asked for without end.
  me.notes.note.doc.missing = true;
  me.notes.note.write("line", text);
  again.changed("note");
  await wait();
  await wait();
  assert.equal(again.isAsked(card), undefined);
  assert.deepEqual(me.reads, ["other", "note"]);
  end.abort();
  assert.deepEqual(me.errors, []);
});
