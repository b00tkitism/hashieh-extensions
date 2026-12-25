import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["plugins/flashcards/ai.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const { registerAIDrafts, parseDraft } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);

class Element {
  children = [];
  value = "";
  classList = { add() {} };
  append(...items) {
    this.children.push(...items);
  }
  replaceChildren(...items) {
    this.children = items;
  }
  setAttribute(name, value) {
    this[name] = value;
  }
  focus() {
    this.focused = true;
  }
  dispatchEvent(event) {
    events.push([this.textContent, this.value, event.type]);
    this["on" + event.type]?.(event);
  }
}
/** What the host hears of, and keeps as a draft. */
let events = [];

async function fixture(context, options = {}) {
  globalThis.document = { createElement: () => new Element() };
  events = [];
  context.after(() => delete globalThis.document);
  const lifetime = new AbortController();
  const commands = new Map();
  const metadata = new Map();
  const schedules = new Map();
  const calls = [];
  const notices = [];
  const controls = new Map();
  const listeners = new Map();
  const subscribe = (name, callback) => {
    listeners.set(name, callback);
    return { dispose: () => listeners.delete(name) };
  };
  const storage = (entries) => ({
    get: (name) => structuredClone(entries.get(name)),
    set: (name, value) => entries.set(name, structuredClone(value)),
    delete: (name) => entries.delete(name),
    entries: () => structuredClone(Object.fromEntries(entries)),
  });
  const delivered = { whenSynced: async () => {} };
  const block = { id: "source", text: "Paris is the capital of France." };
  const workspace = { id: "workspace", activeDocId: "doc" };
  let selected = {
    workspace: workspace.id,
    doc: "doc",
    id: block.id,
    offset: 0,
    selected: "Paris",
  };
  if (options.wholeBlock)
    selected = { ...selected, offset: -1, selected: block.text };
  const doc = {
    id: "doc",
    canWrite: true,
    block: () => structuredClone(block),
    records: () => storage(metadata),
    transact: (callback) => {
      assert(doc.canWrite);
      callback();
    },
    onDidChange: (callback) => subscribe("source", callback),
    ...delivered,
  };
  const ai = {
    availability: async () => ({ available: true }),
    async *stream(request) {
      calls.push(request);
      yield '{"question":"Which city?",';
      yield '"answer":"Paris"}';
    },
    async *chat(request) {
      calls.push(request);
      yield {
        type: "object",
        value: { question: "Which city?", answer: "Paris" },
      };
      yield { type: "finish", reason: "stop" };
    },
  };
  let mount;
  let closed = false;
  let panelElement;
  let panelOptions;
  const ctx = {
    ai,
    signal: lifetime.signal,
    commands: { register: (name, callback) => commands.set(name, callback) },
    selection: {
      get: () => selected,
      onDidChange: (callback) => subscribe("selection", callback),
    },
    workspaces: {
      current: workspace,
      onDidClose: (callback) => subscribe("workspace", callback),
    },
    docs: {
      list: () => [doc.id],
      get: async () => doc,
      onDidChangeActive: (callback) => subscribe("active", callback),
    },
    storage: {
      workspace: {
        ...storage(schedules),
        ...delivered,
        canWrite: !options.readOnly,
      },
      device: storage(new Map()),
    },
    ui: {
      notify: (message) => notices.push(message),
      controls: Object.fromEntries(
        ["textarea", "button"].map((kind) => [
          kind,
          (label) => {
            const element = new Element();
            element.textContent = label;
            controls.set(label, element);
            return element;
          },
        ]),
      ),
      openPanel(_title, render, options) {
        panelOptions = options;
        panelElement = new Element();
        mount = render(panelElement, {
          close() {
            closed = true;
            mount.dispose();
          },
        });
      },
    },
  };
  registerAIDrafts(ctx);
  context.after(() => mount?.dispose());
  await commands.get("flashcards.ai")();
  return {
    ai,
    calls,
    block,
    doc,
    metadata,
    schedules,
    notices,
    lifetime,
    ctx,
    listeners,
    controls,
    /** The host fills the fields of a draft in like this. */
    fill(label, value) {
      const field = controls.get(label);
      field.value = value;
      field.oninput({ isTrusted: false });
    },
    get options() {
      return panelOptions;
    },
    get closed() {
      return closed;
    },
    get status() {
      return panelElement.children.find((element) => element.role === "status")
        ?.textContent;
    },
    click: (label, trusted = true) =>
      controls.get(label).onclick({ isTrusted: trusted }),
    select(value) {
      selected = value;
      listeners.get("selection")();
    },
  };
}

test("draft parser accepts only bounded well-formed question and answer JSON", () => {
  const draft = { question: " Question? ", answer: " Answer " };
  assert.deepEqual(parseDraft(JSON.stringify(draft)), {
    question: "Question?",
    answer: "Answer",
  });
  assert.deepEqual(parseDraft("```json\n" + JSON.stringify(draft) + "\n```"), {
    question: "Question?",
    answer: "Answer",
  });
  for (const value of [
    null,
    [],
    {},
    { ...draft, code: "alert(1)" },
    { ...draft, question: " " },
    { ...draft, answer: "\ud800" },
    { ...draft, question: "x".repeat(2001) },
    { ...draft, answer: "x".repeat(4001) },
  ]) {
    assert.throws(() => parseDraft(JSON.stringify(value)));
  }
  assert.throws(() => parseDraft("```json\n{}\n``` execute()"));
  assert.throws(() => parseDraft(" ".repeat(8193)));
});

test("drafts send only the explicit selection, require a trusted save and preserve source and independent schedules", async (context) => {
  const state = await fixture(context);
  const unrelated = {
    doc: "other",
    block: "card",
    state: { due: "2030-01-01", reps: 12 },
  };
  state.schedules.set("schedule:other:card", unrelated);
  const original = state.block.text;
  assert.equal(state.calls.length, 0);
  await state.click("Generate draft", false);
  assert.equal(state.calls.length, 0);
  await state.click("Generate draft");
  assert.deepEqual(state.calls[0].context, [
    { label: "Selected flashcard source", text: "Paris" },
  ]);
  assert.equal(state.metadata.size, 0);
  assert.equal(state.schedules.size, 1);
  assert.equal(state.controls.get("Question").disabled, false);
  assert.equal(state.controls.get("Question").focused, true);
  state.controls.get("Question").value = "Edited question?";
  state.controls.get("Answer").value = "Edited answer";
  await state.click("Save card", false);
  assert.equal(state.metadata.size, 0);
  await state.click("Save card");
  await state.click("Save card");
  assert.equal(state.closed, true);
  assert.equal(state.block.text, original);
  const [, , , [name, { created, ...whole }]] = state.metadata;
  assert.match(name, /^card:/);
  state.metadata.delete(name);
  const question = {
    question: "Edited question?",
    answer: "Edited answer",
    answerSource: original,
  };
  assert.deepEqual(Object.fromEntries(state.metadata), question);
  assert.deepEqual(whole, { ...question, doc: "doc", block: "source" });
  assert.equal(created, state.schedules.get("schedule:doc:source").created);
  assert.equal(state.schedules.get("schedule:doc:source").state.reps, 0);
  assert.deepEqual(state.schedules.get("schedule:other:card"), unrelated);
  assert.equal(state.schedules.size, 2);
  assert.equal(state.listeners.size, 0);
});

test("a draft that was not saved can be edited and saved when it is back", async (context) => {
  const first = await fixture(context);
  const { draft } = first.options;
  assert.match(draft, /^ai:doc:source:\w+$/);
  await first.click("Generate draft");
  assert.deepEqual(events, [["Question", "Which city?", "input"]]);

  const other = await fixture(context, { wholeBlock: true });
  assert.notEqual(other.options.draft, draft, "a draft is about its text");

  const state = await fixture(context);
  assert.equal(state.options.draft, draft);
  state.fill("Question", "Which city?");
  assert.equal(state.controls.get("Save card").disabled, true);
  state.fill("Answer", "Paris, France");
  assert.equal(state.controls.get("Question").disabled, false);
  assert.equal(state.controls.get("Generate draft").disabled, true);
  await state.click("Save card");
  assert.equal(state.closed, true);
  assert.equal(state.metadata.get("answer"), "Paris, France");
  assert.equal(state.calls.length, 0);
});

test("starting over offers to generate a draft again", async (context) => {
  const state = await fixture(context);
  state.fill("Question", "Which city?");
  state.fill("Question", "");
  assert.equal(state.controls.get("Generate draft").disabled, false);
  assert.equal(state.controls.get("Question").disabled, true);
});

test("discarding a generated card leaves no metadata or schedule", async (context) => {
  const state = await fixture(context);
  await state.click("Generate draft");
  await state.click("Discard");
  await state.click("Save card");
  assert.equal(state.closed, true);
  assert.equal(state.metadata.size, 0);
  assert.equal(state.schedules.size, 0);
});

test("whole-block selections supply the block text without requiring a text range", async (context) => {
  const state = await fixture(context, { wholeBlock: true });
  await state.click("Generate draft");
  assert.deepEqual(state.calls[0].context, [
    { label: "Selected flashcard source", text: state.block.text },
  ]);
  assert.equal(state.controls.get("Save card").disabled, false);
});

for (const reason of ["offline", "unavailable", "permission_denied", "quota"]) {
  test(`unavailable AI (${reason}) leaves normal source and schedules untouched`, async (context) => {
    const state = await fixture(context);
    state.ai.availability = async () => ({ available: false, reason });
    await state.click("Generate draft");
    assert.equal(state.calls.length, 0);
    assert.equal(state.controls.get("Save card").disabled, true);
    assert.equal(state.metadata.size, 0);
    assert.equal(state.schedules.size, 0);
    assert(state.status.length > 10);
  });
}

for (const change of [
  "source",
  "metadata",
  "readonly",
  "document",
  "workspace",
  "selection",
  "disposal",
]) {
  test(`a ${change} change invalidates a completed draft without overwriting data`, async (context) => {
    const state = await fixture(context);
    await state.click("Generate draft");
    if (change === "source") state.block.text = "Changed source";
    if (change === "metadata")
      state.metadata.set("question", "Independent card");
    if (change === "readonly") state.doc.canWrite = false;
    if (change === "document")
      state.ctx.workspaces.current.activeDocId = "other";
    if (change === "workspace")
      state.ctx.workspaces.current = { id: "other", activeDocId: "doc" };
    if (change === "selection")
      state.select({
        workspace: "workspace",
        doc: "doc",
        id: "source",
        offset: 1,
        selected: "aris",
      });
    if (change === "disposal") state.lifetime.abort();
    const before = [
      structuredClone(state.metadata),
      structuredClone(state.schedules),
    ];
    await state.click("Save card");
    assert.deepEqual([state.metadata, state.schedules], before);
    assert.equal(state.controls.get("Save card").disabled, true);
  });
}

test("malformed or interrupted output cannot be saved and retry starts clean", async (context) => {
  const state = await fixture(context);
  const valid = state.ai.stream;
  for (const fail of [false, true]) {
    state.ai.stream = async function* () {
      yield fail ? '{"question":"Question?","answer":"Answer"}' : "Not JSON";
      if (fail)
        throw Object.assign(new Error("private provider data"), {
          code: "transport",
        });
    };
    await state.click("Generate draft");
    assert.equal(state.controls.get("Save card").disabled, true);
    assert.equal(state.status.includes("private provider"), false);
    assert.equal(state.metadata.size, 0);
    assert.equal(state.schedules.size, 0);
  }
  state.ai.stream = valid;
  await state.click("Generate draft");
  assert.equal(state.controls.get("Save card").disabled, false);
});

for (const action of ["Stop", "Discard", "source invalidation"]) {
  test(`${action} cancels the exact stream and discards late output`, async (context) => {
    const state = await fixture(context);
    const started = Promise.withResolvers();
    const release = Promise.withResolvers();
    let signal;
    state.ai.stream = async function* (request) {
      signal = request.signal;
      started.resolve();
      await release.promise;
      yield '{"question":"Late?","answer":"Late"}';
    };
    const pending = state.click("Generate draft");
    await started.promise;
    if (action === "source invalidation") {
      state.listeners.get("source")({
        changed: ["source"],
        added: [],
        removed: [],
      });
    } else await state.click(action);
    assert.equal(signal.aborted, true);
    release.resolve();
    await pending;
    assert.equal(state.controls.get("Save card").disabled, true);
    assert.equal(state.metadata.size, 0);
    assert.equal(state.schedules.size, 0);
  });
}

test("a newer server returns the card as one checked value", async (context) => {
  const state = await fixture(context);
  state.ai.availability = async () => ({ available: true, chat: true });
  state.ai.stream = () => assert.fail("The text request is for older servers");
  await state.click("Generate draft");
  const [{ messages, instructions, responseSchema, signal }] = state.calls;
  // The source is not mixed with the instructions.
  assert.deepEqual(messages, [{ role: "user", content: "Paris" }]);
  assert.equal(instructions.includes("Paris"), false);
  assert.deepEqual(responseSchema.required, ["question", "answer"]);
  assert.equal(signal.aborted, false);
  assert.equal(state.controls.get("Question").value, "Which city?");
  assert.equal(state.controls.get("Answer").value, "Paris");
  assert.equal(state.controls.get("Save card").disabled, false);
});

test("a newer server's failure or blank card can be retried", async (context) => {
  const state = await fixture(context);
  state.ai.availability = async () => ({ available: true, chat: true });
  const valid = state.ai.chat;
  for (const [events, status] of [
    [
      [{ type: "object", value: { question: " ", answer: "Paris" } }],
      /invalid draft/,
    ],
    [[], /invalid draft/],
    [{ code: "invalid_output" }, /invalid draft/],
    [{ code: "rate_limited" }, /Try again shortly/],
  ]) {
    state.ai.chat = async function* () {
      if (!Array.isArray(events))
        throw Object.assign(new Error("private data"), events);
      yield* events;
    };
    await state.click("Generate draft");
    assert.match(state.status, status);
    assert.equal(state.controls.get("Save card").disabled, true);
  }
  state.ai.chat = valid;
  await state.click("Generate draft");
  assert.equal(state.controls.get("Save card").disabled, false);
});

test("a change of the source stops a request to a newer server", async (context) => {
  const state = await fixture(context);
  state.ai.availability = async () => ({ available: true, chat: true });
  state.ai.chat = async function* () {
    state.block.text = "Changed source";
    yield { type: "object", value: { question: "Late?", answer: "Late" } };
  };
  await state.click("Generate draft");
  assert.match(state.status, /Source changed/);
  assert.equal(state.controls.get("Question").value, "");
  assert.equal(state.controls.get("Save card").disabled, true);
});

test("a draft for a workspace that cannot be changed never starts", async (context) => {
  const state = await fixture(context, { readOnly: true });
  assert.match(state.notices[0], /only read this workspace/);
  assert.equal(state.controls.size, 0);
  assert.equal(state.calls.length, 0);
});

test("a draft that cannot be saved leaves nothing in the note or the workspace", async (context) => {
  const state = await fixture(context);
  await state.click("Generate draft");
  state.doc.transact = () => {
    throw new Error("Read-only document");
  };
  await state.click("Save card");
  assert.equal(state.metadata.size, 0);
  assert.equal(state.schedules.size, 0);
  assert.match(state.status, /could not be saved/);
});
