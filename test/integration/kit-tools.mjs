import assert from "node:assert/strict";
import { test } from "node:test";
import { createAI, createWorkspace } from "@affine-ext/test-kit";

// "-" tests the host that the installed package brings.
const checkout = process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const pluginId = "org.example.tools";
const text = (maxLength) => ({ type: "string", maxLength });
const object = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const outputSchema = object({
  summary: text(400),
  operations: {
    type: "array",
    minItems: 1,
    maxItems: 4,
    items: object({
      type: { ...text(30), enum: ["text.replace"] },
      blockId: text(64),
      start: { type: "integer", minimum: 0 },
      expected: text(100),
      replacement: text(100),
    }),
  },
});
function release(version = 1, options = {}) {
  return {
    manifest: {
      id: pluginId,
      name: "Tool fixture",
      version: `${version}.0.0`,
      sdkVersion: "1.0.0",
      tier: "stable",
      main: "dist/renderer.js",
      platforms: ["web"],
      capabilities: options.readOnly ? ["ai.tools"] : ["ai.tools", "workspace.write"],
    },
    create: () => ({
      activate(ctx) {
        ctx.ai.registerTool({
          id: "echo",
          kind: "read",
          description: "Return synthetic test input",
          inputSchema: object({ value: text(64) }),
          outputSchema: text(100),
          dependsOn: options.dependsOn,
          run: options.run ?? ((input) => `v${version}:${input.value}`),
        });
        const edit =
          !options.readOnly &&
          ctx.ai.registerTool({
            id: "replace",
            kind: "propose-edit",
            description: "Propose a synthetic replacement",
            inputSchema: object({ value: text(64) }),
            outputSchema: options.planSchema === null ? undefined : (options.planSchema ?? outputSchema),
            run: (input) => ({
              summary: "Replace the first word",
              operations: options.operations ?? [
                {
                  type: "text.replace",
                  blockId: "first",
                  start: 0,
                  expected: "Hello",
                  replacement: input.value,
                },
              ],
            }),
          });
        return { unregister: () => edit?.dispose() };
      },
    }),
  };
}
async function setup(context, options = {}) {
  const workspace = await createWorkspace({
    checkout,
    ai: createAI(),
    paragraphs: { first: "Hello world", second: "Independent" },
  });
  context.after(() => workspace.dispose());
  const editor = await workspace.editor("Author");
  await editor.install(release(1, options));
  const tool = (kind) => editor.tools.list().find((item) => item.kind === kind);
  return {
    workspace,
    editor,
    tool,
    propose: () => editor.tools.invoke(tool("propose-edit"), { value: "Hi" }),
  };
}

test("a proposal whose outputSchema fits no plan fails when its plugin starts", async (context) => {
  await assert.rejects(setup(context, { planSchema: object({ text: text(9) }) }), (error) => {
    assert.match(`${error.message} ${error.cause?.message}`, /outputSchema: no plan of a propose-edit tool/);
    return true;
  });
  await setup(context, { planSchema: null });
});

test("tool fixtures discover real namespaced descriptors and validate input/output and duplicates", async (context) => {
  const { editor, tool } = await setup(context);
  const action = tool("read");
  assert.equal(action.id, pluginId + ":echo");
  assert.equal(action.owner.version, "1.0.0");
  assert.equal(await editor.tools.invoke(action, { value: "hello" }), "v1:hello");
  action.description = "Changed detached copy";
  assert.notEqual(tool("read").description, action.description);
  await assert.rejects(editor.tools.invoke(action, { value: 5 }), { code: "invalid_request" });
  await editor.tools.invoke(action, { value: "once" }, { requestId: "duplicate" });
  await assert.rejects(
    editor.tools.invoke(action, { value: "twice" }, { requestId: "duplicate" }),
    { code: "duplicate_request" },
  );
  await editor.install(release(2, { run: () => 42 }));
  await assert.rejects(editor.tools.invoke(tool("read"), { value: "malformed" }), {
    code: "tool_failed",
  });
  assert.equal("approve" in editor.context.ai, false);
  assert.equal(editor.doc.block("first").text, "Hello world");
});

test("a tool for the workspace works without a note, and shows what it wants to show", async (context) => {
  const ai = createAI();
  const workspace = await createWorkspace({ checkout, ai, paragraphs: { first: "Hello" } });
  context.after(() => workspace.dispose());
  const editor = await workspace.editor("Author");
  await editor.install({
    ...release(),
    create: () => ({
      activate(ctx) {
        for (const scope of ["document", "workspace"]) {
          ctx.ai.registerTool({
            id: `in-${scope}`,
            kind: "read",
            description: "Count",
            scope,
            inputSchema: object({}),
            outputSchema: object({ count: { type: "integer" } }),
            run: (_, { docId }) => ({
              count: docId ? 1 : 0,
              display: {
                markdown: "**one**",
                links: [
                  { docId: editor.doc.id, label: "Open" },
                  { docId: "missing", label: "Gone" },
                ],
              },
            }),
          });
        }
      },
    }),
  });
  const { tools } = editor;
  assert.equal(tools.list().length, 2);
  const [tool, ...others] = tools.list({ withoutNote: true });
  assert.deepEqual(others, []);
  assert.equal(tool.scope, "workspace");
  const displays = [];
  const onDisplay = (display) => displays.push(display);
  assert.deepEqual(await tools.invoke(tool, {}, { withoutNote: true, onDisplay }), { count: 0 });
  assert.deepEqual(await tools.invoke(tool, {}), { count: 1 });
  assert.deepEqual(displays, [
    { markdown: "**one**", links: [{ docId: editor.doc.id, label: "Open" }] },
  ]);

  const card = { label: "Card", text: "Bonjour" };
  assert.equal(await editor.context.ai.openChat({ prompt: "Why?", context: [card] }), true);
  assert.deepEqual(ai.drafts, [{ prompt: "Why?", context: "Card:\n\nBonjour" }]);
  ai.setChat(false);
  assert.equal(await editor.context.ai.openChat(), false);
});

test("tool fixtures void a read only if what it depends on changes", async (context) => {
  for (const [dependsOn, change, delivered] of [
    [undefined, "document", true],
    [undefined, "editor", true],
    [undefined, "session", false],
    ["document", "document", false],
    ["document", "selection", true],
    ["selection", "selection", false],
  ]) {
    const finish = Promise.withResolvers();
    const { editor, tool } = await setup(context, { dependsOn, run: () => finish.promise });
    const pending = editor.tools.invoke(tool("read"), { value: "wait" });
    editor.tools.invalidate(change);
    finish.resolve("answer");
    if (delivered) assert.equal(await pending, "answer");
    else await assert.rejects(pending, { code: "stale_context" });
  }
});

test("proposal fixtures use actual preparation and confirmation with Undo/Redo and peer convergence", async (context) => {
  const { workspace, editor, propose } = await setup(context);
  const peer = await workspace.editor("Peer");
  await peer.install(release());
  peer.doc.transact(() => peer.doc.setText("second", "Independent peer edit"));
  await workspace.sync();
  const proposal = await propose();
  assert.equal(editor.doc.block("first").text, "Hello world");
  assert.equal(editor.tools.proposal(proposal.proposalId).status, "pending");
  const review = editor.tools.review(proposal.proposalId);
  assert.deepEqual(review.preview.changes, [
    { target: "first", before: "Hello world", after: "Hi world" },
  ]);
  review.preview.changes[0].after = "Changing a detached preview cannot change the approved plan";
  assert.equal(review.state().status, "reviewing");
  assert.equal((await review.approve()).status, "applied");
  await assert.rejects(review.approve(), { code: "stale_proposal" });
  await workspace.sync();
  assert.equal(peer.doc.block("first").text, "Hi world");
  editor.undo();
  await workspace.sync();
  assert.equal(peer.doc.block("first").text, "Hello world");
  assert.equal(peer.doc.block("second").text, "Independent peer edit");
  editor.redo();
  await workspace.sync();
  assert.equal(peer.doc.block("first").text, "Hi world");
});

test("rejected and cancelled proposals never mutate a document or leave actionable controls", async (context) => {
  const { editor, propose } = await setup(context);
  const rejected = await propose();
  const review = editor.tools.review(rejected.proposalId);
  review.reject();
  assert.equal(review.state().status, "rejected");
  await assert.rejects(review.approve(), { code: "stale_proposal" });
  const cancelled = await propose();
  editor.tools.cancel();
  assert.equal(editor.tools.proposal(cancelled.proposalId).status, "rejected");
  assert.equal(editor.tools.review(cancelled.proposalId), undefined);
  assert.equal(editor.doc.block("first").text, "Hello world");
});

test("proposal fixture expiration uses the real single-use deadline", async (context) => {
  const { editor, propose } = await setup(context);
  const proposal = await propose();
  context.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  context.mock.timers.tick(300_001);
  assert.equal(editor.tools.proposal(proposal.proposalId).status, "expired");
  assert.equal(editor.tools.review(proposal.proposalId), undefined);
  assert.equal(editor.doc.block("first").text, "Hello world");
});

test("a proposal survives a change of the editor and an unrelated edit", async (context) => {
  const { editor, propose } = await setup(context);
  const review = editor.tools.review((await propose()).proposalId);
  editor.tools.invalidate();
  editor.doc.transact(() => editor.doc.setText("second", "Written meanwhile"));
  assert.equal((await review.approve()).status, "applied");
  assert.equal(editor.doc.block("first").text, "Hi world");
  assert.equal((await review.undo()).status, "undone");
  assert.equal(editor.doc.block("first").text, "Hello world");
  assert.equal(editor.doc.block("second").text, "Written meanwhile");
});

test("a plugin can ask for a review itself, of an edit and of its own action", async (context) => {
  const { editor } = await setup(context);
  const ctx = editor.context;
  const docId = editor.doc.id;
  let confirmed = 0;
  const answer = ctx.ai.review({
    summary: "Greet",
    documents: [
      {
        docId,
        operations: [
          { type: "text.replace", blockId: "first", start: 0, expected: "Hello", replacement: "Hi" },
        ],
      },
    ],
    action: {
      details: [{ label: "Then", value: "count" }],
      confirm() {
        confirmed++;
      },
    },
  });
  let review;
  while (!review) {
    await new Promise((resolve) => setImmediate(resolve));
    [review] = editor.tools.reviews();
  }
  assert.deepEqual(review.preview.details, [{ label: "Then", value: "count" }]);
  assert.equal(confirmed, 0);
  assert.equal((await review.approve()).status, "applied");
  const result = await answer;
  assert.equal(result.status, "applied");
  assert.equal(result.action, "applied");
  assert.equal(confirmed, 1);
  assert.equal(editor.doc.block("first").text, "Hi world");
  assert.deepEqual(editor.tools.reviews(), []);
  await result.undo();
  assert.equal(editor.doc.block("first").text, "Hello world");
});

test("the dialog can undo the changes of a review whose action failed", async (context) => {
  const { editor } = await setup(context);
  const answer = editor.context.ai.review({
    summary: "Greet and send",
    documents: [
      {
        docId: editor.doc.id,
        operations: [
          { type: "text.replace", blockId: "first", start: 0, expected: "Hello", replacement: "Hi" },
        ],
      },
    ],
    action: {
      details: [{ label: "Send to", value: "Ann" }],
      confirm() {
        throw new Error("No connection");
      },
    },
  });
  let review;
  while (!review) {
    await new Promise((resolve) => setImmediate(resolve));
    [review] = editor.tools.reviews();
  }
  const { status, notice } = await review.approve();
  assert.deepEqual([status, notice], ["failed", "incomplete"]);
  assert.equal((await answer).status, "failed");
  assert.equal(editor.doc.block("first").text, "Hi world");
  assert.equal((await review.undo()).status, "undone");
  assert.equal(editor.doc.block("first").text, "Hello world");
});

for (const change of ["source", "readonly", "permission", "unregister", "peer"]) {
  test(`proposal fixtures reject stale ${change} state`, async (context) => {
    const { workspace, editor, propose } = await setup(context);
    const peer = change === "peer" ? await workspace.editor("Peer") : undefined;
    if (peer) await peer.install(release());
    const proposal = await propose();
    const review = editor.tools.review(proposal.proposalId);
    if (change === "source")
      editor.doc.transact(() => editor.doc.setText("first", "Source changed"));
    if (change === "readonly") editor.setWritable(false);
    if (change === "permission") editor.setReadable(false);
    if (change === "unregister") editor.exports.unregister();
    if (peer) {
      peer.doc.transact(() => peer.doc.setText("first", "Peer changed"));
      await workspace.sync();
    }
    assert.equal(review.state().status, "stale");
    await assert.rejects(review.approve(), { code: "stale_proposal" });
    // A refused note cannot be read either. Look at it with access restored.
    editor.setReadable(true);
    assert.notEqual(editor.doc.block("first").text, "Hi world");
  });
}

test("malformed edit batches are rejected before any Yjs mutation", async (context) => {
  const { editor, propose } = await setup(context, {
    operations: [
      { type: "text.replace", blockId: "first", start: 0, expected: "Hello", replacement: "Hi" },
      { type: "text.replace", blockId: "second", start: 999, expected: "wrong", replacement: "No" },
    ],
  });
  await assert.rejects(propose(), { code: "conflict" });
  assert.equal(editor.doc.block("first").text, "Hello world");
  assert.equal(editor.doc.block("second").text, "Independent");
});

test("plugin-only tool upgrades, corrupt packages, rollback and restart invalidate old descriptors and proposals", async (context) => {
  const { editor, propose, tool } = await setup(context);
  const original = tool("read");
  const oldContext = editor.context;
  const proposal = await propose();
  const review = editor.tools.review(proposal.proposalId);
  await editor.install(release(2));
  assert.equal(oldContext.signal.aborted, true);
  assert.notEqual(tool("read").revision, original.revision);
  await assert.rejects(editor.tools.invoke(original, { value: "old" }), {
    code: "tool_unavailable",
  });
  await assert.rejects(review.approve(), { code: "stale_proposal" });
  assert.equal(await editor.tools.invoke(tool("read"), { value: "new" }), "v2:new");
  await assert.rejects(editor.install(release(3), { corrupt: true }));
  assert.equal(await editor.tools.invoke(tool("read"), { value: "retained" }), "v2:retained");
  await editor.rollback();
  assert.equal(await editor.tools.invoke(tool("read"), { value: "restored" }), "v1:restored");
  const beforeRestart = tool("read");
  await editor.restart();
  await assert.rejects(editor.tools.invoke(beforeRestart, { value: "stale" }), {
    code: "tool_unavailable",
  });
  assert.equal(editor.doc.block("first").text, "Hello world");
});

for (const cancel of ["signal", "stop", "offline", "dispose"]) {
  test(`tool fixtures cancel pending work on ${cancel}`, async (context) => {
    const started = Promise.withResolvers();
    const { editor, tool } = await setup(context, {
      run: async (_input, { signal }) => {
        started.resolve();
        await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }));
        signal.throwIfAborted();
        return "unreachable";
      },
    });
    const controller = new AbortController();
    const pending = editor.tools.invoke(
      tool("read"),
      { value: "wait" },
      { signal: controller.signal },
    );
    const stopped = assert.rejects(pending, { code: "cancelled" });
    await started.promise;
    if (cancel === "signal") controller.abort();
    if (cancel === "stop") editor.tools.cancel();
    if (cancel === "offline") editor.setOnline(false);
    if (cancel === "dispose") editor.dispose();
    await stopped;
  });
}
