import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["plugins/flashcards/content.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const { mask, content } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);

const records = (entries) => ({
  get: (name) => entries[name],
  entries: () => entries,
});

test("cloze uses the selected occurrence even with non-BMP text and identical answers", () => {
  const text = "🍎 red and red";
  assert.equal(
    mask(text, { text: "red", offset: text.lastIndexOf("red") }),
    "🍎 red and […]",
  );
  assert.equal(mask("Paired: " + text, { text: "red", offset: 0 }), undefined);
  assert.equal(
    mask("Only red remains", { text: "red", offset: 0 }),
    "Only […] remains",
  );
  assert.equal(mask("Rewritten", { text: "red", offset: 0 }), undefined);
});

test("card follows child edits and never follows a circular child list indefinitely", () => {
  const parent = {
    id: "p",
    text: "Which colours?",
    children: ["a", "missing"],
  };
  const a = { id: "a", text: "Red", children: ["b"] };
  const b = { id: "b", text: "Blue", children: ["p"] };
  const doc = {
    block: (id) => ({ a, b, p: parent })[id],
    records: () => records({ question: "Which colours?", children: true }),
  };
  assert.deepEqual(content(doc, parent), {
    question: "Which colours?",
    answer: "Red\n  Blue",
    invalid: false,
  });
  b.text = "Green";
  assert.equal(content(doc, parent).answer, "Red\n  Green");
  parent.children.length = 0;
  assert.equal(content(doc, parent).invalid, true);
});

test("AI answers preserve source text and become stale when their source changes", () => {
  const fields = new Map([
    ["question", "Capital?"], ["answer", "Paris"],
    ["answerSource", "Paris is the capital of France."],
  ]);
  const doc = { records: () => records(Object.fromEntries(fields)) };
  const block = { id: "source", text: "Paris is the capital of France." };
  assert.deepEqual(content(doc, block), { question: "Capital?", answer: "Paris", invalid: false });
  block.text = "Changed source";
  assert.deepEqual(content(doc, block), { question: "Capital?", answer: "Paris", invalid: true });
  fields.delete("answer");
  fields.delete("answerSource");
  assert.deepEqual(content(doc, block), { question: "Capital?", answer: "Changed source", invalid: false });
});
