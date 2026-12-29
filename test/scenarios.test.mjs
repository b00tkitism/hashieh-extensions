import assert from "node:assert/strict";
import { test } from "node:test";
import { createTimeline } from "../packages/test-kit/timeline.mjs";

function timeline(t, now = 0) {
  const clock = createTimeline({ now });
  t.after(() => clock.dispose());
  return clock;
}

test("time is private to the scenario, with deterministic ties and awaited handlers", async (t) => {
  const date = Date.now;
  const timer = globalThis.setTimeout;
  const a = timeline(t);
  const b = timeline(t);
  const calls = [];
  const run = async ({ key, now, elapsed }) => {
    await Promise.resolve();
    calls.push([key, now, elapsed]);
  };
  a.schedule("a", { at: 5, every: 5 }, run);
  a.schedule("b", { at: 10 }, run);
  const sent = await a.advance(12);
  assert.deepEqual(calls, [
    ["a@5", 5, 5],
    ["a@10", 10, 10],
    ["b@10", 10, 10],
  ]);
  assert.equal(sent.length, 3);
  assert(Object.isFrozen(sent) && sent.every(Object.isFrozen));
  assert.deepEqual([a.now, a.elapsed, b.now, b.elapsed], [12, 12, 0, 0]);
  assert.equal(Date.now, date);
  assert.equal(globalThis.setTimeout, timer);
});

test("sleep, missed intervals and clock jumps consume each occurrence once", async (t) => {
  const clock = timeline(t);
  for (const missed of ["all", "latest", "skip"]) {
    clock.schedule(missed, { at: 10, every: 10, missed }, () => {});
    clock.schedule("one-" + missed, { at: 10, missed }, () => {});
  }
  clock.sleep(35);
  const sent = await clock.advance();
  assert.deepEqual(
    sent.map((item) => item.key),
    ["all@10", "one-all@10", "one-latest@10", "all@20", "all@30", "latest@30"],
  );
  assert(sent.every(({ now, elapsed }) => now === 35 && elapsed === 35));
  clock.setTime(5);
  assert.deepEqual(await clock.advance(30), []);
  clock.setTime(40);
  assert.deepEqual(
    (await clock.advance()).map((item) => item.key),
    ["all@40", "latest@40", "skip@40"],
  );
  clock.setTime(71);
  assert.deepEqual(
    (await clock.advance()).map((item) => item.key),
    ["all@50", "all@60", "all@70", "latest@70"],
  );
  assert.equal(clock.elapsed, 65);
});

test("backoff uses elapsed time even when wall time moves in both directions", async (t) => {
  const clock = timeline(t, 1000);
  const waits = [5, 7];
  const seen = [];
  clock.schedule("pull", { at: 1000, retryDelays: waits }, async (event) => {
    seen.push([event.key, event.attempt, event.elapsed, event.now]);
    if (event.attempt < 3) throw new Error("temporary");
  });
  waits.length = 0;
  await clock.advance();
  clock.setTime(2000);
  await clock.advance(4);
  assert.equal(seen.length, 1);
  clock.setTime(42);
  await clock.advance(8);
  assert.deepEqual(seen, [
    ["pull@1000", 1, 0, 1000],
    ["pull@1000", 2, 5, 43],
    ["pull@1000", 3, 12, 50],
  ]);
});

test("lost acknowledgements and redelivery to another device preserve the operation key", async (t) => {
  const clock = timeline(t);
  const writes = new Set();
  const observed = [];
  const device = (name) => (event) => {
    observed.push([name, event.attempt, event.duplicate]);
    if (writes.has(event.key)) return;
    writes.add(event.key);
    throw new Error("acknowledgement lost");
  };
  clock.schedule("save", { at: 10, retryDelays: [5] }, device("first"));
  const [delivery] = await clock.advance(10);
  const copy = await clock.duplicate(delivery, device("second"));
  assert.equal(copy.key, delivery.key);
  await clock.duplicate(delivery);
  await clock.advance(5);
  assert.deepEqual([...writes], ["save@10"]);
  assert.deepEqual(observed, [
    ["first", 1, false],
    ["second", 1, true],
    ["first", 1, true],
    ["first", 2, false],
  ]);
  await assert.rejects(clock.duplicate({ ...delivery }), /Unknown/);
  await assert.rejects(timeline(t).duplicate(delivery), /Unknown/);
});

test("a terminal failure is visible and a retry does not consume another occurrence", async (t) => {
  const clock = timeline(t);
  const seen = [];
  clock.schedule("push", { at: 1, every: 2, retryDelays: [2] }, (event) => {
    seen.push([event.key, event.attempt]);
    if (event.scheduledAt === 1) throw new Error("still refused");
  });
  await assert.rejects(clock.advance(9), /still refused/);
  assert.equal(clock.now, 3);
  await clock.advance(2);
  assert.deepEqual(seen, [
    ["push@1", 1],
    ["push@3", 1],
    ["push@1", 2],
    ["push@5", 1],
  ]);
});

test("cancellation invalidates queued retries and old inputs even when the name is reused", async (t) => {
  const clock = timeline(t);
  const old = clock.schedule(
    "send",
    { at: 1, every: 1, retryDelays: [3] },
    () => {
      throw new Error("lost");
    },
  );
  const [event] = await clock.advance(1);
  old.dispose();
  const current = clock.schedule("send", { at: 10 }, () => {});
  old.dispose();
  assert(event.signal.aborted && old.signal.aborted && !current.signal.aborted);
  await assert.rejects(clock.duplicate(event), /cancelled/);
  assert.deepEqual(await clock.advance(8), []);
  clock.dispose();
  assert(current.signal.aborted);
  assert.throws(() => clock.sleep(10), /disposed/);
  await assert.rejects(clock.advance(), /disposed/);
});

test("no nested clock mutation during an asynchronous delivery and abort on disposal", async (t) => {
  const clock = timeline(t);
  const hold = Promise.withResolvers();
  let called = 0;
  clock.schedule("wait", { at: 0, every: 1 }, async (event) => {
    called++;
    event.signal.addEventListener("abort", () => hold.resolve());
    await hold.promise;
  });
  const running = clock.advance(10);
  await assert.rejects(clock.advance(), /already delivering/);
  assert.throws(() => clock.sleep(0), /already delivering/);
  assert.throws(() => clock.setTime(10), /already delivering/);
  clock.dispose();
  await running;
  assert.equal(called, 1);
  assert.equal(clock.now, 0);
});

test("invalid inputs and excessive catch-up never block a test run", async (t) => {
  const clock = timeline(t);
  assert.throws(() => clock.schedule("a", { at: -1 }, () => {}), /at/);
  assert.throws(
    () => clock.schedule("a", { at: 1, every: 0 }, () => {}),
    /positive/,
  );
  assert.throws(
    () => clock.schedule("a", { at: 1, missed: "none" }, () => {}),
    /policy/,
  );
  assert.throws(
    () => clock.schedule("a", { at: 1, retryDelays: [0.1] }, () => {}),
    /retry/,
  );
  assert.throws(() => clock.sleep(Infinity), /sleep/);
  await assert.rejects(clock.advance(-1), /advance/);
  clock.schedule("a", { at: 0, every: 1 }, () => {});
  assert.throws(() => clock.schedule("a", { at: 1 }, () => {}), /Duplicate/);
  await assert.rejects(clock.advance(10001), /Too many/);
});
