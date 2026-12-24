import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createAI,
  createWorkspace,
  releaseFromDirectory,
} from "@affine-ext/test-kit";

const id = "org.example.assistant";

async function setup(t: import("node:test").TestContext) {
  const ai = createAI();
  const lab = await createWorkspace({
    ai,
    dom: true,
    paragraphs: { first: "Entropy grows." },
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  editor.permissions.answer(true);
  await editor.install(await releaseFromDirectory(import.meta.dirname));
  const page = await editor.mount(`${id}.panel`);
  const { element } = page;
  const source = element.querySelector("select")!;
  source.value = "note";
  const [ask, stop] = element.querySelectorAll("button");
  const status = () => element.querySelector('[role="status"]')!.textContent;
  const answer = () => element.querySelector("form ~ div")!.textContent;
  const shows = (text: RegExp) =>
    editor.ui.waitFor(() => text.test(status() ?? ""));
  return { ai, editor, page, ask, stop, answer, shows };
}

test("an answer streams, can be stopped and failures are explained", async (t) => {
  const { ai, editor, ask, stop, answer, shows } = await setup(t);
  ai.enqueue({ chunks: ["It never ", "shrinks."] });
  ask.click();
  await shows(/^Done$/);
  assert.equal(answer(), "It never shrinks.");
  assert.deepEqual(ai.calls[0].context, [
    { label: "Note", text: "Entropy grows." },
  ]);

  // The second piece never comes: the user stops.
  const never = new Promise<void>(() => {});
  ai.enqueue({ chunks: ["It ", { text: "not", wait: never }] });
  ask.click();
  await editor.ui.waitFor(() => answer() === "It ");
  stop.click();
  await shows(/^Stopped\..*incomplete/);
  assert.equal(ask.disabled, false);

  ai.enqueue({ chunks: ["Half"], outcome: "limit_exceeded" });
  ask.click();
  await shows(/^Too long\..*incomplete/);
});

test("chat reads the headings and renames one after the user agrees", async (t) => {
  const { editor } = await setup(t);
  const tools = editor.tools.list();
  const tool = (kind: string) => tools.find((item) => item.kind === kind)!;
  assert.deepEqual(await editor.tools.invoke(tool("read"), {}), {
    headings: [],
  });
  const result = (await editor.tools.invoke(tool("propose-edit"), {
    title: "Thermodynamics",
  })) as { proposalId: string };
  const review = editor.tools.review(result.proposalId)!;
  const headings = () =>
    editor.doc.blocks().filter((block) => block.text === "Thermodynamics");
  assert.equal(headings().length, 0);
  assert.equal((await review.approve())?.status, "applied");
  assert.equal(headings()[0]?.props.type, "h1");
  editor.undo();
  assert.equal(headings().length, 0);
});

test("the selection that is sent is the one of the note, as it is now", async (t) => {
  const { ai, editor, page, ask, shows } = await setup(t);
  const source = page.element.querySelector("select")!;
  source.value = "selection";
  const sent = async () => {
    const before = ai.calls.length;
    ai.enqueue({ chunks: ["Yes."] });
    ask.click();
    await shows(/^(Done|There is no text to send\.)$/);
    if (ai.calls.length === before) return undefined;
    return ai.calls.at(-1)!.context![0].text;
  };
  // Selected while the panel was already there, without its command.
  editor.select({ id: "first", offset: 0, length: 7 });
  assert.equal(await sent(), "Entropy");
  editor.select({ id: "first", offset: 8, length: 5 });
  assert.equal(await sent(), "grows");
  // A field of the panel ends the selection in the note. The choice stays.
  editor.select([]);
  assert.equal(await sent(), "grows");
  // A caret is a new choice: nothing is selected.
  editor.select({ id: "first", offset: 1, length: 0 });
  assert.equal(await sent(), undefined);
  // Text that changed after it was selected is not sent.
  editor.select({ id: "first", offset: 0, length: 7 });
  editor.doc.transact(() => editor.doc.replaceText("first", 0, 7, "Heat"));
  editor.select([]);
  assert.equal(await sent(), undefined);
});

test("text selected in one note is not sent from another", async (t) => {
  const { ai, editor, page, ask, shows } = await setup(t);
  page.element.querySelector("select")!.value = "selection";
  editor.select({ id: "first", offset: 0, length: 7 });
  // The kit has no sidebar to open: the command fails after it has run.
  await editor.runCommand("org.example.assistant.open").catch(() => {});
  editor.select([]);
  page.update({ docId: "other" });
  ask.click();
  await shows(/^There is no text to send\.$/);
  assert.equal(ai.calls.length, 0);
});

test("a question left behind with its note says nothing", async (t) => {
  const { ai, editor, page, ask, stop, shows } = await setup(t);
  const status = page.element.querySelector('[role="status"]')!;
  for (const source of ["selection", "note"]) {
    page.element.querySelector("select")!.value = source;
    ask.click();
    // Before the permission, the server and the note have answered.
    page.update({ docId: source });
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(status.textContent, "");
    assert.equal(ask.disabled, false);
    assert.equal(stop.disabled, true);
  }
  assert.equal(ai.calls.length, 0);
  // The next question has the status to itself.
  page.update({ docId: editor.docId });
  ai.enqueue({ chunks: ["Yes."] });
  ask.click();
  await shows(/^Done$/);
});
