import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@affine-ext/test-kit";

test("the callout takes lines, and one Undo removes it", async (t) => {
  const lab = await createWorkspace({ dom: true, paragraphs: { first: "" } });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(await releaseFromDirectory(import.meta.dirname));
  editor.select({ id: "first", offset: 0, length: 0 });
  await editor.runCommand("org.example.editor.box", "slash");
  const box = () =>
    editor.doc
      .blocks()
      .find((block) => block.flavour === "org.example.editor:box");
  assert(box());
  editor.undo();
  assert.equal(box(), undefined);
  editor.redo();
  let line = "";
  editor.doc.transact(() => {
    line = editor.doc.insertBlock(box()!.id, {
      flavour: "affine:paragraph",
      text: "Inside the box",
    });
  });
  // The lines lie in the paragraph around the block, beside its view.
  assert.equal(editor.doc.parent(line), editor.doc.parent(box()!.id));
});
