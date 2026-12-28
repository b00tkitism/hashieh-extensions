// Runs the built plugin against the real extension host, without the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

test("the command adds a check box that can be ticked and undone", async (t) => {
  const lab = await createWorkspace({ dom: true, paragraphs: { first: "" } });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(await releaseFromDirectory(import.meta.dirname));
  editor.select({ id: "first", offset: 0, length: 0 });
  await editor.runCommand("__ID__.add", "slash");
  const block = editor.doc
    .blocks()
    .find((item) => item.flavour === "__ID__:check");
  assert(block);
  editor.doc.transact(() =>
    editor.doc.updateCustomBlock(block.id, { props: { done: true } }),
  );
  assert.equal(editor.doc.customBlock(block.id)?.props.done, true);
  editor.undo();
  assert.equal(editor.doc.customBlock(block.id)?.props.done, false);
});
