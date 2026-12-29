import assert from "node:assert/strict";
import { test } from "node:test";
import { createAI, createWorkspace, expectNoLeaks } from "@hashieh-ext/test-kit";
import "./kit-activation.mjs";
import "./kit-assistant.mjs";
import "./kit-built.mjs";
import "./kit-canvas.mjs";
// Before kit-device.mjs, whose last test takes the clipboard away for good.
import "./kit-ui.mjs";
import "./kit-device.mjs";
import "./kit-drafts.mjs";
import "./kit-first-party.mjs";
import "./kit-graph.mjs";
import "./kit-http.mjs";
import "./kit-plugins.mjs";
import "./kit-presence.mjs";
import "./kit-reads.mjs";
import "./kit-storage.mjs";
import "./kit-session.mjs";
import "./kit-simulators.mjs";
import "./kit-scenarios.mjs";
import "./kit-tasks.mjs";
import "./kit-tools.mjs";
import "./kit-undo.mjs";
import "./kit-workers.mjs";

// "-" tests the host that the installed package brings.
const checkout = process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const id = "org.example.counter";
const flavour = id + ":counter";
const aiRequest = () => ({
  prompt: "Draft a question",
  context: [{ label: "Selection", text: "Synthetic source" }],
});
async function waitForAI(ai, count) {
  for (let attempt = 0; attempt < 200 && ai.calls.length < count; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal(ai.calls.length, count);
}
const manifest = {
  id,
  name: "Counter",
  version: "1.0.0",
  sdkVersion: "1.0.0",
  tier: "stable",
  main: "dist/renderer.js",
  platforms: ["web"],
  capabilities: ["storage", "workspace.write"],
};
function release(version = 1) {
  return {
    manifest: { ...manifest, version: `${version}.0.0` },
    create: () => ({
      async activate(ctx) {
        const doc = await ctx.docs.current();
        return {
          record(key, value) {
            doc.transact(() => doc.records("first").set(key, value));
          },
          all: () => doc.records("first").entries(),
        };
      },
    }),
  };
}

test("AI fixtures use real approvals, exact revisions, streaming, errors and offline checks", async (context) => {
  const ai = createAI();
  const lab = await createWorkspace({ checkout, ai });
  context.after(() => lab.dispose());
  const editor = await lab.editor("AI");
  await editor.install(release());
  const workspace = editor.context.workspaces.current;
  assert.equal(await editor.context.docs.canRead(workspace, "doc"), true);
  const writable = [];
  editor.doc.onDidChangeWritable((value) => writable.push(value));
  editor.setReadable(false);
  assert.equal(await editor.context.docs.canRead(workspace, "doc"), false);
  assert.deepEqual(await editor.context.docs.access(workspace, "doc"), {
    read: "denied",
    write: "denied",
  });
  assert.throws(() => editor.doc.blocks(), { code: "permission_denied" });
  editor.setReadable(true);
  assert.equal(await editor.context.docs.canRead(workspace, "doc"), true);
  assert.deepEqual(writable, [false, true]);
  assert.deepEqual(await editor.context.ai.availability(), {
    available: false,
    reason: "permission_denied",
  });
  const approved = {
    ...release(2),
    manifest: {
      ...manifest,
      version: "2.0.0",
      capabilities: [...manifest.capabilities, "ai.generate"],
    },
  };
  await editor.install(approved);
  assert.deepEqual(await editor.context.ai.availability(), { available: true });
  ai.enqueue({ chunks: ["Draft ", "answer"] });
  assert.equal(await editor.context.ai.generate(aiRequest()), "Draft answer");
  assert.deepEqual(ai.calls[0].context, aiRequest().context);
  assert.equal(ai.calls[0].signal.aborted, true);
  ai.calls[0].context[0].text = "mutated";
  assert.equal(ai.calls[0].context[0].text, "Synthetic source");
  for (const [response, code] of [
    [{ chunks: ["Partial"], outcome: "interrupted" }, "transport"],
    [{ events: [{ type: "text", text: 5 }] }, "provider"],
    [{ outcome: "quota" }, "quota"],
    [{ chunks: ["Half an"], outcome: "limit_exceeded" }, "limit_exceeded"],
    [{ outcome: "filtered" }, "filtered"],
    [{}, "provider"],
  ]) {
    ai.enqueue(response);
    await assert.rejects(editor.context.ai.generate(aiRequest()), {
      name: "AIError",
      code,
    });
  }
  ai.setAvailability({ available: false, reason: "unavailable" });
  assert.deepEqual(await editor.context.ai.availability(), {
    available: false,
    reason: "unavailable",
  });
  ai.setAvailability({ available: true, finishReason: "unknown" });
  assert.deepEqual(await editor.context.ai.availability(), {
    available: true,
    finishReason: "unknown",
  });
  ai.setAvailability({ available: true });
  editor.setOnline(false);
  assert.deepEqual(await editor.context.ai.availability(), {
    available: false,
    reason: "offline",
  });
  editor.setOnline(true);
  const old = editor.context;
  await editor.rollback();
  assert.equal(old.signal.aborted, true);
  await assert.rejects(old.ai.generate(aiRequest()), { code: "cancelled" });
  assert.deepEqual(await editor.context.ai.availability(), {
    available: false,
    reason: "permission_denied",
  });
});

test("AI fixture runs a tool loop, structured output, quota and search by meaning", async (context) => {
  const ai = createAI();
  const lab = await createWorkspace({ checkout, ai });
  context.after(() => lab.dispose());
  const editor = await lab.editor("AI");
  await editor.install({
    ...release(),
    manifest: { ...manifest, capabilities: [...manifest.capabilities, "ai.generate"] },
  });
  const { ai: api, search, workspaces } = editor.context;
  const messages = [{ role: "user", content: "Find the plan" }];
  const inputSchema = {
    type: "object",
    properties: { word: { type: "string", maxLength: 20 } },
    required: ["word"],
    additionalProperties: false,
  };
  const tools = [{ id: "notes.find", description: "Find notes.", inputSchema }];
  const collect = async (request) => {
    const events = [];
    for await (const event of api.chat({ messages, ...request })) events.push(event);
    return events;
  };
  ai.enqueue({ chunks: ["Unused"] });
  await assert.rejects(collect(), { code: "unavailable" });
  let changes = 0;
  const subscription = api.onDidChangeAvailability(() => changes++);
  ai.setAvailability({ available: true, chat: true });
  assert.equal(await api.generate(aiRequest()), "Unused");

  const call = { id: "c1", name: "notes.find", input: { word: "plan" } };
  const usage = { inputTokens: 5, outputTokens: 2 };
  ai.enqueue({ chunks: ["Let me look."], toolCalls: [call], usage });
  assert.deepEqual(await collect({ tools }), [
    { type: "text", text: "Let me look." },
    { type: "tool-call", ...call },
    { type: "finish", reason: "tool-calls", usage },
  ]);
  messages.push(
    { role: "assistant", content: "Let me look.", toolCalls: [call] },
    { role: "tool", toolCallId: "c1", content: "Friday" },
  );
  ai.enqueue({ chunks: ["Friday."] });
  assert.equal((await collect({ tools })).at(-1).reason, "stop");
  assert.deepEqual(ai.calls.at(-1).messages, messages);
  ai.enqueue({ toolCalls: [{ ...call, input: {} }] });
  await assert.rejects(collect({ tools }), { code: "invalid_output" });
  ai.enqueue({ object: { word: "plan" } });
  assert.deepEqual((await collect({ responseSchema: inputSchema }))[0], {
    type: "object",
    value: { word: "plan" },
  });
  ai.enqueue({ outcome: "rate_limited", retryAfterMs: 500 });
  await assert.rejects(collect(), { code: "rate_limited", retryAfterMs: 500 });

  assert.equal(await api.quota(), undefined);
  ai.setQuota({ used: 1, limit: null });
  assert.deepEqual(await api.quota(), { used: 1, limit: null });
  const workspace = workspaces.current;
  await assert.rejects(search.semantic(workspace, "plan"), { code: "unavailable" });
  const hit = { docId: "doc", title: "Doc", excerpt: "The plan", score: 1 };
  ai.setSearchHits([hit, { ...hit, docId: "deleted" }]);
  assert.deepEqual(await search.semantic(workspace, "plan"), [hit]);

  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(changes, 0);
  editor.setOnline(false);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(changes, 1);
  await assert.rejects(api.quota(), { code: "offline" });
  editor.setOnline(true);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(changes, 2);
  subscription.dispose();
});

test("AI fixture waits stop promptly on cancellation, timeout, disposal and plugin-only updates", async (context) => {
  const ai = createAI();
  const lab = await createWorkspace({ checkout, ai });
  context.after(() => lab.dispose());
  const editor = await lab.editor("AI");
  const plugin = (version) => ({
    ...release(version),
    manifest: {
      ...manifest,
      version: `${version}.0.0`,
      capabilities: [...manifest.capabilities, "ai.generate"],
    },
  });
  await editor.install(plugin(1));
  const original = editor.doc.block("first").text;
  const controller = new AbortController();
  ai.enqueue({ wait: new Promise(() => {}) });
  const pending = editor.context.ai.generate({
    ...aiRequest(),
    signal: controller.signal,
  });
  const stopped = assert.rejects(pending, { code: "cancelled" });
  await waitForAI(ai, 1);
  controller.abort();
  await stopped;
  ai.enqueue({ wait: new Promise(() => {}) });
  await assert.rejects(
    editor.context.ai.generate({ ...aiRequest(), timeoutMs: 20 }),
    { code: "timeout" },
  );
  ai.enqueue({ wait: new Promise(() => {}) });
  const replaced = editor.context.ai.generate(aiRequest());
  const cancelled = assert.rejects(replaced, { code: "cancelled" });
  await waitForAI(ai, 3);
  await editor.install(plugin(2));
  await cancelled;
  ai.enqueue({ chunks: ["New revision"] });
  assert.equal(await editor.context.ai.generate(aiRequest()), "New revision");
  assert.equal(editor.doc.block("first").text, original);
  ai.enqueue({ wait: new Promise(() => {}) });
  const ending = assert.rejects(editor.context.ai.generate(aiRequest()), {
    code: "cancelled",
  });
  await waitForAI(ai, 5);
  editor.dispose();
  await ending;
});
async function setup(t) {
  const lab = await createWorkspace({
    checkout,
    paragraphs: { first: "سلام" },
  });
  t.after(() => lab.dispose());
  return lab;
}

test("the test kit requires approval, rejects corrupt bytes, restores offline and isolates profiles", async (t) => {
  const lab = await setup(t);
  const one = await lab.editor("A");
  const two = await lab.editor("B");
  let loaded = 0;
  const plugin = {
    manifest,
    create: () => {
      loaded++;
      return release().create();
    },
  };
  one.setOnline(false);
  await assert.rejects(one.install(plugin), /offline/);
  await assert.rejects(one.restart(), /offline|cached|Could not reach/);
  one.setOnline(true);
  await assert.rejects(one.install(plugin, { corrupt: true }), /integrity/);
  assert.equal(loaded, 0);
  await one.install(plugin);
  const drafts = await one.context.storage.local.open("drafts");
  await drafts.commit([{ key: "key", value: "private" }]);
  const initial = one.context;
  one.setOnline(false);
  await one.restart();
  assert(initial.signal.aborted);
  assert.equal(loaded, 2);
  await assert.rejects(drafts.get("key"), /disposed|closed/i);
  assert.equal(
    (await (await one.context.storage.local.open("drafts")).get("key")).value,
    "private",
  );
  await two.install(plugin);
  assert.deepEqual(
    await (await two.context.storage.local.open("drafts")).keys(),
    [],
  );
  await assert.rejects(one.install(release(2)), /offline/);
  assert.equal(one.context.plugin.version, "1.0.0");
});

test("a failed upgrade leaves the approved revision recoverable, including offline", async (t) => {
  const lab = await setup(t);
  const a = await lab.editor("A");
  await a.install(release());
  await assert.rejects(a.install(release(2), { corrupt: true }), /integrity/);
  a.setOnline(false);
  await a.restart();
  assert.equal(a.context.plugin.version, "1.0.0");
  a.setOnline(true);
  const failed = {
    ...release(2),
    create: () => ({
      activate() {
        throw new Error("Cannot activate this version");
      },
    }),
  };
  await assert.rejects(a.install(failed), /Cannot activate/);
  a.setOnline(false);
  await a.rollback();
  assert.equal(a.context.plugin.version, "1.0.0");
  await a.restart();
  assert.equal(a.context.plugin.version, "1.0.0");
});

test("two editors merge independent offline writes; presence, permissions and delivery have separate lifetimes", async (t) => {
  const lab = await setup(t);
  const [a, b] = await Promise.all([lab.editor("Alice"), lab.editor("Bob")]);
  await Promise.all([a.install(release()), b.install(release())]);
  const updates = [];
  const visible = [];
  a.doc.watchDelivery((state) => updates.push(state));
  a.doc.presence.join("first", (state) => visible.push(state));
  const session = b.doc.presence.join("first", () => {});
  const before = visible.length;
  const publisher = a.doc.presence.join("first", (state) =>
    visible.push(state),
  );
  await Promise.resolve();
  publisher.update({ cursor: 1 });
  assert.equal(
    visible.length,
    before + 1,
    "own pointer updates must not echo the remote peer",
  );
  session.update({ cursor: 9 });
  assert.equal(visible.at(-1).peers[0].name, "Bob");
  assert.equal(visible.at(-1).peers[0].data.cursor, 9);
  a.setOnline(false);
  assert.equal(visible.at(-1).disconnected.length, 1);
  a.exports.record("a", "first");
  b.exports.record("b", "second");
  await lab.sync();
  assert.deepEqual(b.exports.all(), { b: "second" });
  assert.equal(updates.at(-1).pending, 1);
  a.setOnline(true);
  await lab.sync();
  assert.deepEqual(a.exports.all(), { a: "first", b: "second" });
  assert.deepEqual(a.exports.all(), b.exports.all());
  assert.equal(updates.at(-1).completed, 1);
  assert.equal(updates.at(-1).pending, 0);
  b.setWritable(false);
  assert(!session.active);
  assert.throws(() => b.exports.record("a", "lost"), /Read-only/);
  assert.throws(
    () => b.context.storage.workspace.set("revoked", true),
    /Read-only/,
  );
  assert.throws(() => session.update({ cursor: 10 }), /closed/);
  assert.deepEqual(visible.at(-1), { peers: [], disconnected: [] });
  b.setWritable(true);
  b.exports.record("c", 1);
  await lab.sync();
  assert.equal(a.exports.all().c, 1);
  const doc = a.doc;
  lab.dispose();
  assert.throws(() => doc.block("first"), /disposed|closed/i);
  await assert.rejects(lab.sync(), /disposed/);
});

test("multiple releases keep the correct alternate after cancellation, rollback and restart", async (t) => {
  const lab = await setup(t);
  const a = await lab.editor("A");
  for (let version = 1; version <= 5; version++) {
    await a.install(release(version));
    assert.equal(a.context.plugin.version, `${version}.0.0`);
  }
  await assert.rejects(a.install(release(6), { corrupt: true }), /integrity/);
  a.setOnline(false);
  await a.rollback();
  await a.restart();
  assert.equal(a.context.plugin.version, "4.0.0");
  a.setOnline(true);
  await a.install(release(7));
  await a.rollback();
  assert.equal(a.context.plugin.version, "4.0.0");
});

test("a missing rollback leaves the running plugin and its subscriptions intact", async (t) => {
  const lab = await setup(t);
  const a = await lab.editor("A");
  await a.install(release());
  const plugin = a.context;
  const session = a.doc.presence.join("first", () => {});
  await assert.rejects(a.rollback(), /No previous release/);
  assert.equal(session.active, true);
  assert.equal(a.context, plugin);
  a.setOnline(false);
  await assert.rejects(a.rollback(), /No previous release/);
  assert.equal(a.context, plugin);
});

test("only requested capabilities are granted, and a disposed profile cannot reactivate", async (t) => {
  const lab = await setup(t);
  const a = await lab.editor("A");
  await a.install({
    ...release(),
    manifest: { ...manifest, capabilities: [] },
  });
  assert.equal(a.doc.canWrite, false);
  assert.throws(() => a.exports.record("x", 1), /workspace.write|Read-only/);
  assert.throws(
    () => a.doc.presence.join("first", () => {}),
    /workspace.write|Read-only/,
  );
  await assert.rejects(
    async () => a.context.storage.local.open("drafts"),
    /storage/,
  );
  const ready = Promise.withResolvers();
  const hold = Promise.withResolvers();
  const updating = a.install({
    ...release(2),
    create: () => ({
      async activate(ctx) {
        ready.resolve(ctx.signal);
        await hold.promise;
      },
    }),
  });
  const signal = await ready.promise;
  await assert.rejects(a.restart(), /busy/);
  a.dispose();
  assert(signal.aborted);
  hold.resolve();
  await assert.rejects(updating, /disposed|cancel/i);
  await assert.rejects(a.restart(), /disposed/);
  assert.throws(() => a.context, /disposed/);
});

test("a second write during sync needs its own acknowledgement", async (t) => {
  const lab = await setup(t);
  const a = await lab.editor("Writer");
  const b = await lab.editor("Reader");
  await Promise.all([a.install(release()), b.install(release())]);
  const counts = [];
  a.doc.watchDelivery((s) => counts.push([s.pending, s.completed]));
  a.exports.record("n", 1);
  await new Promise(setImmediate);
  a.exports.record("n", 2);
  await lab.sync();
  assert.deepEqual(counts.at(-1), [1, 1]);
  await lab.sync();
  assert.deepEqual(counts.at(-1), [0, 2]);
  assert.equal(b.exports.all().n, 2);
  a.exports.record("n", 3);
  await a.restart();
  await lab.sync();
  assert.deepEqual(counts.at(-1), [1, 2]);
  assert.equal(b.exports.all().n, 3);
});

test("delivery separates this device from the server and names what refuses a change", async (t) => {
  const lab = await setup(t);
  const a = await lab.editor("Writer");
  const b = await lab.editor("Reader");
  await Promise.all([a.install(release()), b.install(release())]);
  const states = [];
  a.doc.watchDelivery((state) => states.push(state));
  const last = () => {
    const { status, savedLocally, completed, error } = states.at(-1);
    return [status, savedLocally, completed, error?.code];
  };
  a.exports.record("n", 1);
  assert.deepEqual(last(), ["saving", 0, 0, undefined]);
  await a.doc.whenSynced({ stage: "local" });
  assert.deepEqual(last(), ["syncing", 1, 0, undefined]);
  a.setOnline(false);
  assert.deepEqual(last(), ["offline", 1, 0, "offline"]);
  a.setOnline(true);
  const delivered = a.doc.whenSynced();
  await lab.sync();
  await delivered;
  assert.deepEqual(last(), ["idle", 1, 1, undefined]);

  a.failDelivery("server", "permission_denied");
  a.exports.record("n", 2);
  assert.deepEqual(last().slice(0, 1), ["failed"]);
  await assert.rejects(a.doc.whenSynced(), { code: "permission_denied" });
  await lab.sync();
  assert.equal(b.exports.all().n, 1);
  a.failDelivery("server");
  await lab.sync();
  await a.doc.whenSynced({ stage: "local" });
  assert.deepEqual(last(), ["idle", 2, 2, undefined]);
  assert.equal(b.exports.all().n, 2);

  const sync = [];
  a.doc.watchSync((state) => sync.push(state));
  a.failDelivery("local", "quota");
  a.exports.record("n", 3);
  assert.deepEqual(last(), ["failed", 2, 2, "quota"]);
  assert(sync.at(-1).updating && sync.at(-1).localErrorMessage);
  await assert.rejects(a.doc.whenSynced({ stage: "local" }), { code: "quota" });
  a.failDelivery("local");
  await a.doc.whenSynced({ stage: "local" });
  assert.deepEqual(last(), ["syncing", 3, 2, undefined]);
  await lab.sync();
  a.undo();
  assert.equal(states.at(-1).pending, 1, "Undo has to reach the server too");
  await lab.sync();
  assert.equal(states.at(-1).status, "idle");

  const shared = [];
  a.context.storage.workspace.watchDelivery((state) => shared.push(state));
  a.context.storage.workspace.set("cards", 1);
  assert.equal(shared.at(-1).status, "saving");
  const stored = a.context.storage.workspace.whenSynced();
  await lab.sync();
  await stored;
  assert.equal(shared.at(-1).completed, 1);
  assert.equal(states.at(-1).pending, 0);
});

test("approved block upgrade, concurrent legacy edit, stale write rejection and offline rollback", async (t) => {
  const lab = await setup(t);
  const a = await lab.editor("Current");
  const b = await lab.editor("Legacy");
  const block = (version) => ({
    manifest: {
      ...release(version).manifest,
      contributes: { blockFlavours: [flavour] },
    },
    create: () => ({
      configure(host) {
        host.registerBlock({
          flavour,
          version,
          defaults: version === 1 ? { count: 0 } : { amount: "0" },
          storage:
            version === 1
              ? undefined
              : {
                  defaults: { count: 0 },
                  decode: ({ count }) => ({ amount: String(count) }),
                  encode: ({ amount }) => ({ count: Number(amount) }),
                },
          mount: () => ({ dispose() {} }),
        });
      },
    }),
  });
  await a.install(block(1));
  await b.install(block(1));
  let key;
  const original = { flavour, text: "Readable", props: { count: 42 } };
  a.doc.transact(() => {
    key = a.doc.insertCustomBlock(original, "first");
  });
  await lab.sync();
  await a.install(block(2));
  const snapshot = a.doc.customBlock(key);
  assert.deepEqual(snapshot.props, { amount: "42" });
  assert.deepEqual(b.doc.customBlock(key), original);
  const update = (editor, value, expected) =>
    editor.doc.transact(() =>
      editor.doc.updateCustomBlock(
        key,
        { ...original, props: value },
        expected,
      ),
    );
  assert.throws(() => update(a, { amount: "0043" }, snapshot), /Lossy/);
  update(b, { count: 43 });
  await lab.sync();
  assert.throws(() => update(a, { amount: "44" }, snapshot), /changed/);
  update(a, { amount: "45" }, a.doc.customBlock(key));
  await lab.sync();
  assert.deepEqual(b.doc.customBlock(key).props, { count: 45 });
  // Both edits start from the same revision, with no opportunity for
  // either expected-snapshot check to observe the other editor's change.
  a.setOnline(false);
  update(a, { amount: "46" }, a.doc.customBlock(key));
  const legacy = b.doc.customBlock(key);
  b.doc.transact(() =>
    b.doc.updateCustomBlock(key, { ...legacy, text: "Revised" }, legacy),
  );
  await lab.sync();
  a.setOnline(true);
  await lab.sync();
  for (const [editor, props] of [
    [a, { amount: "46" }],
    [b, { count: 46 }],
  ]) {
    assert.deepEqual(editor.doc.customBlock(key), {
      flavour,
      text: "Revised",
      props,
    });
    assert.equal(editor.doc.block(editor.doc.parent(key)).text, "Revised");
  }
  // A card counts as one block with the paragraph around it.
  const texts = () => a.doc.blocks().map((block) => block.text);
  const holder = a.doc.parent(key);
  const order = () => a.doc.block(a.doc.parent("first")).children;
  a.doc.transact(() => a.doc.moveBlock(key, { before: "first" }));
  assert.deepEqual(order().slice(0, 2), [holder, "first"]);
  let other;
  a.doc.transact(() => {
    other = a.doc.insertCustomBlock(
      { flavour, text: "Other", props: { amount: "1" } },
      { after: key },
    );
    a.doc.updateCustomBlock(other, { props: { amount: "2" } });
  });
  assert.equal(a.doc.readCustomBlock(other).block.props.amount, "2");
  assert.equal(order()[1], a.doc.parent(other));
  a.doc.transact(() => a.doc.deleteBlock(other));
  assert(!texts().includes("Other"));
  // A new block can be changed and moved before the transaction ends.
  a.doc.transact(() => {
    const line = a.doc.insertBlock(a.doc.parent("first"), {
      flavour: "affine:paragraph",
      text: "New",
    });
    a.doc.updateBlock(line, { type: "h3" });
    a.doc.moveBlock(line, { before: key });
    assert.equal(order()[0], line);
    assert.equal(a.doc.block(line).props.type, "h3");
    a.doc.deleteBlock(line);
  });
  assert(!texts().includes("New"));
  // It takes the place of a blank line, as in the app.
  a.doc.transact(() => {
    const blank = { flavour: "affine:paragraph", text: "" };
    const note = a.doc.parent("first");
    const line = a.doc.insertBlock(note, blank, "first");
    a.doc.records(line).set("mark", "moves along");
    a.doc.moveBlock("first", { after: line, replaceEmpty: true });
    assert.equal(a.doc.block(line), undefined);
    assert.equal(a.doc.records("first").get("mark"), "moves along");
    const next = a.doc.insertBlock(note, blank, "first");
    const card = a.doc.insertCustomBlock(
      { flavour, text: "Card", props: { amount: "1" } },
      { after: next, replaceEmpty: true },
    );
    assert.equal(a.doc.block(next), undefined);
    assert.equal(order()[order().indexOf("first") - 1], a.doc.parent(card));
    // One with a block in it stays.
    const full = a.doc.insertBlock(note, blank, "first");
    const below = a.doc.insertBlock(full, { ...blank, text: "Below" });
    a.doc.moveBlock(below, { after: full, replaceEmpty: true });
    assert.equal(order()[order().indexOf(full) + 1], below);
    [card, full, below].forEach((id) => a.doc.deleteBlock(id));
    assert.throws(() => a.doc.moveBlock("first", { after: below }), {
      code: "not_found",
    });
  });
  assert(!texts().includes("Card"));
  const old = a.doc;
  a.setOnline(false);
  await a.rollback();
  assert.equal(a.context.plugin.version, "1.0.0");
  assert.throws(() => old.customBlock(key), /disposed|closed/i);
  assert.deepEqual(a.doc.customBlock(key).props, { count: 46 });
  assert.equal(a.doc.block(key).text, "Revised");
});

test("repeating an action finds what the plugin does not release", async (context) => {
  const lab = await createWorkspace({ checkout });
  context.after(() => lab.dispose());
  const editor = await lab.editor("Leaks");
  await editor.install(release());
  const ctx = editor.context;
  const open = (forget) => () => {
    const views = [
      ctx.workspaces.onDidOpen(() => {}),
      ctx.docs.onDidChangeActive(() => {}),
    ];
    views.slice(forget).forEach((view) => view.dispose());
  };
  await expectNoLeaks(ctx, open(0));
  await expectNoLeaks(ctx, () => ctx.tasks.run("work", () => {}));
  await assert.rejects(
    expectNoLeaks(ctx, open(1), { cycles: 5 }),
    /event:workspaces\.open \+5$/,
  );
  // Tasks that end by themselves are not leaks, even if nobody waits for them.
  await expectNoLeaks(ctx, () => {
    void ctx.tasks.run(
      "work",
      () => new Promise((done) => setTimeout(done, 300)),
    );
  });
  await assert.rejects(
    expectNoLeaks(
      ctx,
      () => {
        // Stopping the plugin at the end of the test rejects it.
        ctx.tasks.run("poll", () => new Promise(() => {})).catch(() => {});
      },
      { cycles: 5 },
    ),
    /task:poll \+5$/,
  );
});

test("a block with lines and editable text", async (t) => {
  const lab = await setup(t);
  const a = await lab.editor("A");
  const flavour = manifest.id + ":box";
  await a.install({
    manifest: { ...manifest, contributes: { blockFlavours: [flavour] } },
    create: () => ({
      configure: (host) =>
        host.registerBlock({
          flavour,
          version: 1,
          defaults: { open: true },
          children: true,
          editableText: true,
          mount: () => ({ dispose() {} }),
        }),
    }),
  });
  const { doc } = a;
  let box;
  doc.transact(() => {
    box = doc.insertCustomBlock(
      { flavour, text: "Title", props: { open: true } },
      { after: "first" },
    );
    doc.moveBlock("first", box);
  });
  const line = doc.parent(box);
  assert.deepEqual(doc.block(line).children, [box, "first"]);
  doc.transact(() =>
    doc.applyTextEdits([
      { id: line, start: 5, expected: "", replacement: "s" },
    ]),
  );
  assert.equal(doc.customBlock(box).text, "Titles");
  doc.transact(() => doc.updateCustomBlock(box, { text: "" }));
  assert.equal(doc.block(line).text, "");
  assert.throws(() => doc.transact(() => doc.deleteBlock(box)), {
    code: "invalid",
  });
  doc.transact(() => doc.deleteBlock(box, { recursive: true }));
  assert.equal(doc.block("first"), undefined);
});
