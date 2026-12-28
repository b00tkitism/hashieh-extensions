// Runs the built plugin against the real extension host, without the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

test("the command puts a tag at the caret, as one Undo step", async (t) => {
  const lab = await createWorkspace({
    dom: true,
    paragraphs: { first: "Draft " },
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(await releaseFromDirectory(import.meta.dirname));
  editor.select({ id: "first", offset: 6, length: 0 });
  await editor.runCommand("__ID__.todo", "slash");
  assert.equal(editor.doc.block("first")?.text, "Draft {{todo}}");
  editor.undo();
  assert.equal(editor.doc.block("first")?.text, "Draft ");
});
