// The test kit has no BlockSuite editor, so the view is tried in the app (see
// test/integration/examples-browser.mjs). Here: the schema and the view are
// accepted during configure, and the command copes without an editor.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

test("the plugin starts with its schema, also after off and on", async (t) => {
  const lab = await createWorkspace({ dom: true });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(await releaseFromDirectory(import.meta.dirname));
  const plugin = editor.plugin("org.example.meter");
  await editor.runCommand("org.example.meter.insert");
  assert.match(editor.ui.notices().at(-1)!.text, /^Open a note/);
  // Its schema and view stay until the app is loaded again.
  await plugin.disable();
  assert.equal(plugin.status, "pending reload");
  await editor.restart();
  await plugin.enable();
  await editor.runCommand("org.example.meter.insert");
  assert.match(editor.ui.notices().at(-1)!.text, /^Open a note/);
});
