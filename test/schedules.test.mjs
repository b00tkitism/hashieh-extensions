import assert from "node:assert/strict";
import { test } from "node:test";
import * as Y from "yjs";
import { createEmptyCard, fsrs, Rating } from "ts-fsrs";
import {
  readDeck,
  writeSchedule,
  scheduleChanged,
} from "../plugins/flashcards/schedules.ts";

const storage = (doc) => {
  const entries = doc.getMap("plugin:ir.abnoos.flashcards");
  return {
    set: (k, v) => entries.set(k, v),
    entries: () => structuredClone(entries.toJSON()),
  };
};
const card = (block) => ({
  doc: "d",
  block,
  state: createEmptyCard(new Date(0)),
});

test("offline reviews of different cards merge in both orders, preserving legacy schedules", () => {
  const peers = [new Y.Doc(), new Y.Doc()];
  const [a, b] = peers.map(storage);
  const legacy = JSON.parse(
    JSON.stringify({ "d:a": card("a"), "d:b": card("b"), "d:c": card("c") }),
  );
  a.set("deck", legacy);
  Y.applyUpdate(peers[1], Y.encodeStateAsUpdate(peers[0]));
  const scheduler = fsrs();
  for (const [store, key, grade] of [
    [a, "d:a", Rating.Good],
    [b, "d:b", Rating.Easy],
  ]) {
    const entry = readDeck(store)[key];
    const state = scheduler.repeat(entry.state, new Date("2026-01-01"))[grade]
      .card;
    writeSchedule(store, key, { ...entry, state });
  }
  const changes = peers.map((doc) => Y.encodeStateAsUpdate(doc));
  for (const order of [changes, changes.toReversed()]) {
    const merged = new Y.Doc();
    for (const update of order) {
      Y.applyUpdate(merged, update);
    }
    const deck = readDeck(storage(merged));
    assert.equal(deck["d:a"].state.reps, 1);
    assert.equal(deck["d:b"].state.reps, 1);
    assert.notEqual(deck["d:a"].state.due, deck["d:b"].state.due);
    assert.deepEqual(deck["d:c"], legacy["d:c"]);
    assert.deepEqual(storage(merged).entries().deck, legacy);
  }
});

test("removed cards stay removed on late legacy sync and can be recreated", () => {
  const store = storage(new Y.Doc());
  writeSchedule(store, "d:a", null);
  store.set("deck", JSON.parse(JSON.stringify({ "d:a": card("a") })));
  assert.equal(readDeck(store)["d:a"], undefined);
  writeSchedule(store, "d:a", card("a"));
  assert.equal(readDeck(store)["d:a"].state.reps, 0);
  assert.equal(scheduleChanged(["other", "schedule:d:a"]), true);
  assert.equal(scheduleChanged(["deck"]), true);
  assert.equal(scheduleChanged(["unknown"]), false);
});
