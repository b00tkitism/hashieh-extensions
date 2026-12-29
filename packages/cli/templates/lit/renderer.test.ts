// Runs the built plugin against the real extension host, without the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

// Somebody who edits the note while the plugin shows it.
const writer = {
  manifest: {
    id: "org.example.writer",
    name: "Writer",
    version: "1.0.0",
    sdkVersion: "1.1.0" as const,
    tier: "stable" as const,
    main: "dist/renderer.js" as const,
    platforms: ["web" as const],
    capabilities: ["workspace.write" as const],
  },
  create: () => ({}),
};

test("the panel lists the lines of the note and follows edits", async (t) => {
  const lab = await createWorkspace({
    dom: true,
    paragraphs: { first: "Draft" },
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install([
    await releaseFromDirectory(import.meta.dirname),
    writer,
  ]);
  const panel = await editor.mount("__ID__.lines");
  const shows = (text: string) =>
    editor.ui.waitFor(
      () => panel.element.querySelector("li")?.textContent === text,
    );
  await shows("Draft");
  const { docs } = editor.plugin(writer.manifest.id).context;
  const doc = await docs.get({ id: "workspace" }, "doc");
  doc.transact(() => doc.setText("first", "Final"));
  await shows("Final");
  panel.dispose();
  assert.equal(panel.element.isConnected, false);
});
