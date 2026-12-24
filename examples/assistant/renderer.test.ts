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
