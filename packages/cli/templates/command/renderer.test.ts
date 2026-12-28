// Runs the built plugin against the real extension host, without the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

test("Hello shows the selected text", async (t) => {
  const lab = await createWorkspace({
    dom: true,
    paragraphs: { first: "Copy me" },
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(await releaseFromDirectory(import.meta.dirname));
  editor.select({ id: "first", offset: 0, length: 4 });
  await editor.runCommand("__ID__.hello", "more");
  const [panel] = editor.ui.panels();
  assert.equal(panel.title, "Selected text");
  assert.equal(panel.element.querySelector("textarea")?.value, "Copy");
});
