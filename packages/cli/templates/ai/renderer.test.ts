// Runs the built plugin against the real extension host, without the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createAI,
  createWorkspace,
  releaseFromDirectory,
} from "@hashieh-ext/test-kit";

test("Explain streams an answer, and chat can count the lines", async (t) => {
  const ai = createAI();
  const lab = await createWorkspace({
    ai,
    dom: true,
    paragraphs: { first: "Entropy" },
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(await releaseFromDirectory(import.meta.dirname));
  ai.enqueue({ chunks: ["A measure ", "of disorder."] });
  editor.select({ id: "first", offset: 0, length: 7 });
  await editor.runCommand("__ID__.explain", "more");
  const [panel] = editor.ui.panels();
  await editor.ui.waitFor(() => panel.text.includes("Done"));
  assert.match(panel.text, /A measure of disorder\./);
  assert.deepEqual(ai.calls[0].context, [
    { label: "Selection", text: "Entropy" },
  ]);

  const [tool] = editor.tools.list();
  assert.deepEqual(await editor.tools.invoke(tool, {}), { lines: 1 });
});
