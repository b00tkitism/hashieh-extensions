// Runs the built plugin against the real extension host, without the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

// Somebody who adds a tag while the plugin runs.
const writer = {
  manifest: {
    id: "org.example.writer",
    name: "Writer",
    version: "1.0.0",
    sdkVersion: "1.0.0" as const,
    tier: "stable" as const,
    main: "dist/renderer.js" as const,
    platforms: ["web" as const],
    capabilities: ["workspace.write" as const],
  },
  create: () => ({}),
};

test("the command names the tags of the workspace", async (t) => {
  const lab = await createWorkspace({ dom: true });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install([
    await releaseFromDirectory(import.meta.dirname),
    writer,
  ]);
  await editor.runCommand("__ID__.tags");
  assert.equal(editor.ui.notices()[0].text, "No tags yet");
  const { tags } = editor.plugin(writer.manifest.id).context;
  await tags.create({ id: "workspace" }, { name: "Later" });
  await editor.runCommand("__ID__.tags");
  assert.equal(editor.ui.notices().at(-1)?.text, "Later");
});
