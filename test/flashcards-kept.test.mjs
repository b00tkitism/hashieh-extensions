import assert from "node:assert/strict";
import { test } from "node:test";
import { cards, device, meet, settle, text } from "./flashcards-fixture.mjs";

const key = "note:line";
const question = "Capital of France?";
const state = { due: "2027-01-01T00:00:00.000Z", reps: 7 };
const day = 86_400_000;

// A card as each version saves it, with 7 reviews.
const versions = {
  V11(me, line = "line", asks = question) {
    me.notes.note.state.getMap(`ext:${line}`).set("question", asks);
    me.root
      .getMap("shared")
      .set(`schedule:note:${line}`, { doc: "note", block: line, state });
  },
  "1.8.0"(me, line = "line", asks = question) {
    me.notes.note.state.getMap(`ext:${line}`).set("question", asks);
    const age = 2 * day + line.length;
    const created = new Date(Date.now() - age).toISOString();
    me.root.getMap("shared").set(`schedule:note:${line}`, {
      doc: "note",
      block: line,
      state: { ...state, reps: 0 },
      created,
    });
    const at = new Date(Date.now() - day).toISOString();
    me.own.getMap("own").set(`review:note:${line}`, { state, at });
  },
  "1.9.0"(me, line = "line", asks = question) {
    me.make({ question: asks }, line);
    me.review(`note:${line}`);
  },
};
versions["V11, edited now"] = (me, line = "line", asks = question) => {
  versions.V11(me, line, asks);
  const { doc } = me.notes.note;
  const card = me.card(`note:${line}`);
  doc.transact(() => cards.writeQuestion(doc, line, { question: asks }, card));
};
versions["V11, edited with 1.9.0"] = (me, line = "line", asks = question) => {
  versions["V11, edited now"](me, line, asks);
  const records = me.notes.note.doc.records(line);
  for (const [name, { first, ...card }] of Object.entries(records.entries())) {
    if (name.startsWith("card:")) {
      records.set(name, card);
    }
  }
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
          make,
          wait,
          setTime: (time) => t.mock.timers.setTime(time),
          async reload() {
            me = me.reload();
            open();
            await wait();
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
  await t.expect(undefined, { waiting: 0 });
});

const other = "Capital of Norway?";
/** A second card in the line "two", like the first one but with 3 reviews. */
async function addSecond(t) {
  t.me.notes.note.write("two", "Oslo");
  t.make(t.me, "two", other);
  await t.wait();
  t.me.review("note:two", 3);
  await t.reload();
}

forAll("two cards change places by cutting their text", async (t) => {
  await addSecond(t);
  const { note } = t.me.notes;
  const shows = async (one, two, when) => {
    await t.wait();
    const wanted = [
      [one, question, 7],
      [two, other, 3],
    ];
    const byLine = ([a], [b]) => (a < b ? -1 : 1);
    assert.deepEqual(
      t.me.shown().toSorted(byLine),
      wanted.filter(([line]) => line).toSorted(byLine),
      when,
    );
    assert.deepEqual(t.me.errors, []);
  };
  await shows(key, "note:two", "at the start");
  note.paste("new", note.cutText("line"));
  await shows("note:new", "note:two", "the first one moved");
  note.paste("line", note.cutText("two"));
  await shows("note:new", key, "the second one took its place");
  note.paste("two", note.cutText("new"));
  await shows("note:two", key, "both");
  const steps = [
    [undefined, key],
    ["note:new", key],
    ["note:new", undefined],
    ["note:new", "note:two"],
    [undefined, "note:two"],
    [key, "note:two"],
  ];
  for (let i = 0; i < 2; i++) {
    for (const [j, step] of steps.entries()) {
      note.undo();
      await shows(...step, `Undo ${j + 1}`);
    }
    for (const [j, step] of steps.toReversed().slice(1).entries()) {
      note.redo();
      await shows(...step, `Redo ${j + 1}`);
    }
    note.redo();
    await shows("note:two", key, "Redo of all");
  }
  // Undo of the last step, and then it goes somewhere else.
  note.undo();
  await t.wait();
  note.paste("end", { ...note.copy("line"), ...taken(note, "new", question) });
  await shows("note:end", key, "pasted elsewhere");
  await t.reload();
  await shows("note:end", key, "after a reload");
});
/** What is on the clipboard after the text of this empty line was cut. */
const taken = (note, line, asks) => ({
  ...note.copy(line),
  text,
  records: Object.fromEntries(
    Object.entries(note.copy(line).records).filter(([name]) => name !== "left"),
  ),
});

forAll("other text in the line of a card that moved", async (t) => {
  const { note } = t.me.notes;
  note.paste("new", note.cutText("line"));
  await t.expect("note:new", { reload: false });
  note.write("line", "Call the bank");
  await t.expect("note:new");
  // It has no card even if the card is nowhere else.
  t.me.notes.note.remove("new");
  await t.expect();
  t.me.make({ question: "Whom to call?" });
  await t.wait();
  assert.deepEqual(t.me.shown(), [[key, "Whom to call?", 0]]);
});

forAll("Undo after other text in the line of a card that moved", async (t) => {
  const { note } = t.me.notes;
  const reload = { reload: false };
  note.paste("new", note.cutText("line"));
  await t.expect("note:new", reload);
  note.write("line", "Call the bank");
  note.write("line", "");
  for (const _ of [1, 2]) {
    note.undo();
    await t.expect("note:new", reload);
  }
  note.undo();
  await t.expect(undefined, reload);
  note.undo();
  await t.expect(key, reload);
  for (const line of [undefined, "note:new", "note:new", "note:new"]) {
    note.redo();
    await t.expect(line, reload);
  }
});

forAll("a copy of another card in the line of a card", async (t) => {
  await addSecond(t);
  const { note } = t.me.notes;
  // The first card waits. Its line has the question of the second one now.
  const alone = async () => {
    await t.wait();
    assert.deepEqual(t.me.shown(), [["note:two", other, 3]]);
    assert.equal(t.me.sorted().waiting, 1);
  };
  for (const way of ["paste", "redo"]) {
    note.write("line", "");
    note.paste("line", note.copy("two"));
    for (let i = 0; way === "redo" && i < 4; i++) {
      note[i < 2 ? "undo" : "redo"]();
      await t.wait();
      assert.equal(t.me.shown().length, i === 1 ? 2 : 1);
    }
    await alone();
    assert.deepEqual(await closed(t), [["note:two", 3]]);
    note.undo();
    note.undo();
    await t.wait();
    assert.equal(t.me.shown().length, 2);
  }
  note.write("line", "");
  note.paste("line", note.copy("two"));
  await alone();
  await t.reload();
  await alone();
  t.me.notes.note.remove("two");
  await t.wait();
  assert.deepEqual(t.me.shown(), [[key, other, 3]]);
});

forAll("a copy of another card in the line that a card left", async (t) => {
  await addSecond(t);
  const { note } = t.me.notes;
  const text = note.copy("line");
  t.me.notes.other.paste("copy", text);
  note.write("line", "");
  note.paste("line", note.copy("two"));
  // Only a note that is open looks after its copies.
  await t.wait();
  await t.reload();
  const wanted = [
    ["note:two", other, 3],
    ["other:copy", question, 7],
  ];
  assert.deepEqual(t.me.shown().toSorted(), wanted);
  assert.deepEqual(
    (await closed(t)).toSorted(),
    wanted.map(([at, , reps]) => [at, reps]),
  );
});

/** The cards and their reviews if no note is open. */
async function closed(t) {
  const { ctx, ws, listed } = t.me;
  const end = new AbortController();
  const lines = cards.watchLines(ctx, ws, end.signal, () => {});
  const deck = cards.openDeck(ctx);
  lines.follow(deck);
  await t.wait();
  end.abort();
  const { cards: shown } = cards.sortOut(deck, listed, lines.lineAt);
  return shown.map(([at, { state }]) => [at, state.reps]);
}

forAll("the clock of the next person is behind", async (t) => {
  const { note } = t.me.notes;
  note.paste("new", note.cutText("line"));
  await t.expect("note:new", { reload: false });
  const [now, hour] = [Date.now(), 3_600_000];
  t.setTime(now - hour);
  note.paste("third", note.cutText("new"));
  await t.expect("note:third", { reload: false });
  note.write("new", "Call the bank");
  await t.expect("note:third");
});

forAll("a card with a damaged date moves on", async (t) => {
  const { note } = t.me.notes;
  note.paste("new", note.cutText("line"));
  await t.expect("note:new", { reload: false });
  const shared = t.me.root.getMap("shared");
  const entry = shared.get("schedule:note:new");
  shared.set("schedule:note:new", { ...entry, moved: "no date" });
  note.paste("third", note.cutText("new"));
  await t.expect("note:third", { reload: false });
  note.write("new", "Call the bank");
  await t.expect("note:third");
});

forAll("other text before the card is pasted", async (t) => {
  for (const target of ["note", "other"]) {
    const { note } = t.me.notes;
    const cut = note.cutText("line");
    note.write("line", "Call the bank");
    // So far it can be a new answer.
    await t.expect(key, { reload: false });
    t.me.notes[target].paste("new", cut);
    await t.expect(`${target}:new`, { reload: false });
    t.me.notes[target].undo();
    note.undo();
    note.undo();
    await t.expect(key, { reload: false });
  }
});

forAll("a new answer in the same line, and a copy of it", async (t) => {
  const { note } = t.me.notes;
  note.write("line", "");
  note.write("line", "Lyon");
  await t.expect(key);
  t.me.notes.note.paste("copy", t.me.notes.note.copy("line"));
  await t.expect(key);
  t.me.notes.note.write("line", "Lyon, since today");
  await t.expect(key);
  t.me.notes.note.remove("line");
  await t.expect("note:copy");
});

for (const target of ["note", "other"]) {
  forAll(
    `a copy in ${target} has the card once the line is gone`,
    async (t) => {
      const { note } = t.me.notes;
      t.me.notes[target].paste("copy", note.copy("line"));
      t.me.notes[target].paste("second", note.copy("line"));
      await t.expect(key, { reload: false });
      note.remove("line");
      await t.wait();
      if (target === "other") {
        // Only a note that is open looks after its copies.
        await t.reload();
      }
      await t.expect(`${target}:copy`, { reload: false });
      note.undo();
      await t.expect(key, { reload: false });
      note.redo();
      await t.expect(`${target}:copy`);
      t.me.review(`${target}:copy`, 8);
      t.me.notes[target].remove("copy");
      await t.reload();
      await t.expect(`${target}:second`, { reps: 8 });
    },
  );
}

forAll("a line that was cut is pasted after a copy had its card", async (t) => {
  const { note } = t.me.notes;
  note.paste("copy", note.copy("line"));
  await t.expect(key, { reload: false });
  const cut = note.cut("line");
  await t.expect("note:copy", { reload: false });
  note.paste("new", cut);
  await t.expect("note:new");
});

forAll("Remove card after its text moved", async (t) => {
  const { note } = t.me.notes;
  note.paste("new", note.cutText("line"));
  await t.expect("note:new", { reload: false });
  note.write("line", "Call the bank");
  t.me.removeCard("new");
  await t.expect(undefined, { reload: false, waiting: 0 });
  note.undo();
  await t.expect("note:new", { reload: false });
  note.redo();
  await t.expect();
});

forAll("three cards pass through one line", async (t) => {
  await addSecond(t);
  const third = "Capital of Spain?";
  t.me.notes.note.write("three", "Madrid");
  t.make(t.me, "three", third);
  await t.wait();
  t.me.review("note:three", 5);
  await t.reload();
  const { note } = t.me.notes;
  const shows = async (one, two, three) => {
    await t.wait();
    assert.deepEqual(
      t.me.shown().toSorted(([a], [b]) => (a < b ? -1 : 1)),
      [
        [one, question, 7],
        [two, other, 3],
        [three, third, 5],
      ].toSorted(([a], [b]) => (a < b ? -1 : 1)),
    );
  };
  for (const [from, to] of [
    ["line", "new"],
    ["two", "line"],
    ["line", "second"],
    ["three", "line"],
  ]) {
    note.paste(to, note.cutText(from));
    await t.wait();
  }
  await shows("note:new", "note:second", key);
  for (let i = 0; i < 8; i++) {
    note.undo();
    await t.wait();
  }
  await shows(key, "note:two", "note:three");
  for (let i = 0; i < 8; i++) {
    note.redo();
    await t.wait();
  }
  await shows("note:new", "note:second", key);
});

forAll("a copy of a line whose text is back after a cut", async (t) => {
  const { note } = t.me.notes;
  note.cutText("line");
  await t.expect(undefined, { reload: false });
  note.undo();
  await t.expect(key, { reload: false });
  assert.equal(note.doc.records("line").get("left"), undefined);
  note.paste("copy", note.copy("line"));
  await t.expect(key);
});

forAll("Remove card in an older version, which knows one line", async (t) => {
  const { note } = t.me.notes;
  const taken = note.copy("line");
  note.paste("new", note.cutText("line"));
  await t.expect("note:new", { reload: false });
  const shared = t.me.root.getMap("shared");
  const before = shared.get(`schedule:${key}`);
  t.me.removeCard("new");
  shared.set(`schedule:${key}`, before);
  await t.expect(undefined, { reload: false });
  note.paste("again", taken);
  await t.expect();
});

forAll("Undo of a swap after someone else wrote and learned", async (t) => {
  await addSecond(t);
  const ben = device(["note", "other"]);
  meet(t.me, ben);
  ["note", "other"].forEach((id) => ben.follow(id));
  const { note } = t.me.notes;
  const together = async () => {
    await t.wait();
    meet(t.me, ben);
    await t.wait();
    meet(t.me, ben);
    await t.wait();
  };
  // Everyone has the same cards, and their own learning.
  const shows = async (first, second, bens) => {
    await together();
    for (const [me, one, two] of [
      [t.me, 7, 3],
      [ben, bens, undefined],
    ]) {
      const shown = me.shown();
      const find = (at) => shown.find(([line]) => line === at);
      assert.equal(shown.length, 2);
      assert.deepEqual(find(first), [first, question, one ?? find(first)[2]]);
      assert.deepEqual(find(second), [second, other, two ?? find(second)[2]]);
      assert.deepEqual(me.errors, []);
    }
  };
  note.paste("new", note.cutText("line"));
  await together();
  ben.notes.note.write("bens", "Hello");
  note.paste("line", note.cutText("two"));
  await together();
  ben.notes.note.write("bens", "Hello again");
  note.paste("two", note.cutText("new"));
  await shows("note:two", key);
  ben.review("note:two", 8);
  ben.notes.note.write("bens", "Bye");
  for (let i = 0; i < 6; i++) {
    note.undo();
    await together();
  }
  await shows(key, "note:two", 8);
  assert.equal(note.doc.block("bens").text, "Bye");
  for (let i = 0; i < 6; i++) {
    note.redo();
    await together();
  }
  await shows("note:two", key, 8);
  ben.leave();
});

test("only a card that does not say where it is from gets a note about it", async () => {
  for (const [version, make] of Object.entries(versions)) {
    const me = device();
    const { note } = me.notes;
    note.write("line", text);
    make(me);
    me.follow();
    await settle();
    // Nothing is written until the user does something with the card.
    const { records } = note.copy("line");
    assert.equal("origin" in records, false);
    note.paste("copy", note.copy("line"));
    await settle();
    assert.equal(
      "origin" in note.copy("copy").records,
      ["V11", "1.8.0"].includes(version),
      version,
    );
    assert.deepEqual(note.copy("line").records, records);
    me.leave();
  }
});

test("nothing is written to a note without the right to, or by itself", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const [anna, ben] = [device(), device()];
  anna.notes.note.write("line", text);
  versions.V11(anna);
  meet(anna, ben);
  const { doc } = ben.notes.note;
  [anna, ben].forEach((me) => me.follow());
  let writes = 0;
  const { transact } = doc;
  doc.transact = (...args) => (writes++, transact(...args));
  // Anna's own version is an older one.
  anna.leave();
  anna.notes.note.paste("new", anna.notes.note.cutText("line"));
  meet(anna, ben);
  t.mock.timers.tick(5000);
  await settle();
  assert.equal(writes, 0);
  doc.canWrite = false;
  ben.notes.note.paste("copy", ben.notes.note.copy("new"));
  ben.notes.note.cutText("new");
  await settle();
  assert.equal(writes, 0);
  assert.deepEqual(ben.errors, []);
  ben.leave();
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

test("what version 1.9.1 knew about a note is read again", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const me = device();
  me.notes.note.write("line", text);
  me.make({ question });
  const version = (await me.ctx.docs.versions()).note;
  const { device: local } = me.ctx.storage;
  const card = { doc: "note", block: "line" };
  for (const line of [true, "left"]) {
    local.set("lines:w:note", { version, lines: { line } });
    const end = new AbortController();
    const lines = cards.watchLines(me.ctx, me.ws, end.signal, () => {});
    assert.equal(lines.lineAt(card), undefined);
    lines.follow(cards.openDeck(me.ctx));
    t.mock.timers.tick(1000);
    await settle();
    await settle();
    assert.equal(lines.lineAt(card).sources.length, 1);
    end.abort();
  }
  assert.deepEqual(me.reads, ["note", "note"]);
});

test("two cards of one line are shown before anyone opens the note", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const [anna, ben] = [device(), device()];
  // Of two changes at the same time, the one with the higher number wins.
  [anna.root.clientID, ben.root.clientID] = [2, 1];
  const [first, second] = [anna, ben].map((me) => me.notes.note.state);
  [first.clientID, second.clientID] = [1, 2];
  anna.notes.note.write("line", text);
  meet(anna, ben);
  anna.make({ question: "Of Anna?" });
  t.mock.timers.tick(10);
  ben.make({ question: "Of Ben?" });
  meet(anna, ben);
  // Until then the question can be Ben's and the entry Anna's.
  for (const me of [anna, ben]) {
    assert.deepEqual(me.shown(), [[key, "Of Ben?", 0]]);
    assert.equal(me.sorted().waiting, 0);
  }
});

test("two people paste different cards in one line at the same time", (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const [anna, ben] = [device(), device()];
  const [first, second] = [anna, ben].map((me) => me.notes.note.state);
  [first.clientID, second.clientID] = [1, 2];
  const [mine, other] = [anna, ben].map((me) => me.notes.note);
  mine.write("line", text);
  mine.write("two", "Oslo");
  anna.make({ question });
  t.mock.timers.tick(10);
  anna.make({ question: "Capital of Norway?" }, "two");
  anna.review(key, 7);
  anna.review("note:two", 3);
  const cut = mine.cutText("line");
  meet(anna, ben);
  mine.paste("line", cut);
  other.paste("line", other.copy("two"));
  meet(anna, ben);
  // The line has both, and shows the copy. The card of Anna waits.
  assert.deepEqual(anna.shown(), [["note:two", "Capital of Norway?", 3]]);
  assert.equal(anna.sorted().waiting, 1);
});

test("a card of V11 that moved, was edited with 1.9.0 and moved again", () => {
  const me = device();
  const { note } = me.notes;
  const first = "note:gone";
  note.write("line", text);
  // 1.9.0 saved the line where the question was written last.
  const saved = { question, doc: "note", block: "edited", created: "" };
  const { doc } = note;
  doc.records("line").set("question", question);
  doc.records("line").set("card:-x", saved);
  for (const [block, moved] of [
    ["edited", "2026-01-01T00:00:00.000Z"],
    ["line", "2026-01-02T00:00:00.000Z"],
  ]) {
    const card = { doc: "note", block, state, first, moved };
    me.root.getMap("shared").set(`schedule:note:${block}`, card);
  }
  assert.deepEqual(me.shown(), [[key, question, 7]]);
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
  assert.equal(lines.lineAt(card), undefined);
  await wait();
  assert.equal(!!lines.lineAt(card), true);
  assert.deepEqual(me.reads, ["note", "other"]);
  me.notes.note.write("line", "");
  lines.changed("note");
  await wait();
  assert.equal(lines.lineAt(card), false);
  assert.deepEqual(me.reads, ["note", "other", "note"]);
  end.abort();

  me = me.reload();
  me.notes.other.remove("line");
  const again = start();
  assert.equal(again.lineAt(card), false);
  await wait();
  assert.equal(again.lineAt({ ...card, doc: "other" }), false);
  assert.deepEqual(me.reads, ["other"]);
  // What is not on this device is unknown, and not asked for without end.
  me.notes.note.doc.missing = true;
  me.notes.note.write("line", text);
  again.changed("note");
  await wait();
  await wait();
  assert.equal(again.lineAt(card), undefined);
  assert.deepEqual(me.reads, ["other", "note"]);
  end.abort();
  assert.deepEqual(me.errors, []);
});
