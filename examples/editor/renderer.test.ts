import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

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

test("Control+; types the date where the user is", async (t) => {
  const zone = process.env.TZ;
  t.after(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });
  const lab = await createWorkspace({ dom: true, paragraphs: { first: "" } });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(await releaseFromDirectory(import.meta.dirname));
  // East of UTC, shortly after midnight: UTC is still on the day before.
  process.env.TZ = "Asia/Tehran";
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-24T22:00:00Z"),
  });
  // editor.ui.press is for panels. A key goes to the note that has the focus.
  const page = editor.ui.body.ownerDocument;
  const { KeyboardEvent } = page.defaultView!;
  const note = page.querySelector<HTMLElement>("editor-host")!;
  note.tabIndex = 0;
  note.focus();
  assert.equal(page.activeElement, note);
  // BlockSuite syncs the caret on keydown. Set it in the active note so
  // an empty native selection cannot clear one made before focus.
  editor.select({ id: "first", offset: 0, length: 0 });
  const unhandled = note.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: ";",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    }),
  );
  t.mock.timers.reset();
  assert.equal(unhandled, false, "the shortcut should consume the key");
  const line = () => editor.doc.blocks().find((block) => block.id === "first");
  await editor.ui.waitFor(() => !!line()?.text);
  assert.equal(line()!.text, "2026-12-25");
});
