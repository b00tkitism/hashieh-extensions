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
    records: () => ({
      get: (name) => (name === "children" ? true : undefined),
    }),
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
