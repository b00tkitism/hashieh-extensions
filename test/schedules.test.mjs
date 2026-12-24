import assert from "node:assert/strict";
import { test } from "node:test";
import * as Y from "yjs";
import { createEmptyCard, fsrs, Rating } from "ts-fsrs";
import {
  createCard,
  openDeck,
  readDeck,
  readOnly,
  removeCard,
  saveReview,
  writeSchedule,
  scheduleChanged,
} from "../plugins/flashcards/schedules.ts";

const storage = (doc) => {
  const entries = doc.getMap("plugin:ir.abnoos.flashcards");
  return {
    canWrite: true,
    get: (k) => entries.get(k),
    set: (k, v) => entries.set(k, v),
    delete: (k) => entries.delete(k),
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

test("members share the cards but not their progress, and nothing old is lost", () => {
  const shared = storage(new Y.Doc());
  const reviewed = { ...card("a").state, reps: 4 };
  writeSchedule(shared, "d:a", { ...card("a"), state: reviewed });
  writeSchedule(shared, "d:b", card("b"));
  const before = shared.entries();
  const [nora, omid] = [1, 2].map(() => ({
    storage: { workspace: shared, user: storage(new Y.Doc()) },
  }));
  // Both start from what the workspace has.
  assert.equal(openDeck(nora)["d:a"].state.reps, 4);
  saveReview(nora, "d:a", openDeck(nora)["d:a"], { ...reviewed, reps: 5 });
  assert.equal(openDeck(nora)["d:a"].state.reps, 5);
  assert.equal(openDeck(omid)["d:a"].state.reps, 4);
  assert.deepEqual(shared.entries(), before);
  assert.equal(scheduleChanged(Object.keys(nora.storage.user.entries())), true);
  // An older host has one schedule for everyone, as before.
  const old = { storage: { workspace: shared } };
  saveReview(old, "d:b", openDeck(old)["d:b"], { ...reviewed, reps: 1 });
  assert.equal(openDeck(omid)["d:b"].state.reps, 1);
});

test("a card that is made again starts new for every member", async () => {
  const shared = storage(new Y.Doc());
  const [nora, omid] = [1, 2].map(() => ({
    storage: { workspace: shared, user: storage(new Y.Doc()) },
  }));
  const wait = () => new Promise((resolve) => setTimeout(resolve, 5));
  createCard(nora, "d:a", card("a"));
  for (const member of [nora, omid]) {
    const entry = openDeck(member)["d:a"];
    saveReview(member, "d:a", entry, { ...entry.state, reps: 3 });
    assert.equal(openDeck(member)["d:a"].state.reps, 3);
  }
  removeCard(nora, "d:a");
  assert.deepEqual(openDeck(omid), Object.create(null));
  assert.deepEqual(nora.storage.user.entries(), {});
  await wait();
  createCard(nora, "d:a", card("a"));
  assert.equal(openDeck(nora)["d:a"].state.reps, 0);
  assert.equal(openDeck(omid)["d:a"].state.reps, 0);
});

test("a card and its question are saved together or not at all", () => {
  const ctx = { storage: { workspace: storage(new Y.Doc()) } };
  const refuse = () => {
    throw new Error("Read-only document");
  };
  const { workspace } = ctx.storage;
  assert.throws(() => createCard(ctx, "d:a", card("a"), refuse), /Read-only/);
  assert.deepEqual(workspace.entries(), {});
  createCard(ctx, "d:a", card("a"), () => {});
  const saved = workspace.entries();
  assert.throws(() => removeCard(ctx, "d:a", refuse), /Read-only/);
  assert.deepEqual(workspace.entries(), saved);

  // Without the right to the workspace, the note is never touched.
  workspace.set = () => {
    throw new Error("Read-only workspace");
  };
  const note = () => assert.fail("changed the note");
  assert.throws(() => createCard(ctx, "d:b", card("b"), note), /workspace/);
  assert.throws(() => removeCard(ctx, "d:a", note), /workspace/);
});

test("who may only read is told what it is that cannot be changed", () => {
  const ctx = { storage: { workspace: { canWrite: true } } };
  assert.equal(readOnly(ctx, { canWrite: true }), undefined);
  assert.match(readOnly(ctx, { canWrite: false }), /this note/);
  ctx.storage.workspace.canWrite = false;
  assert.match(readOnly(ctx, { canWrite: true }), /this workspace/);
  // Hosts before "storage-writable" do not say.
  delete ctx.storage.workspace.canWrite;
  assert.equal(readOnly(ctx, { canWrite: true }), undefined);
});
