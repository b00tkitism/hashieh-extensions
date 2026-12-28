import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

test("the overview counts tagged notes, also after off and on", async (t) => {
  const lab = await createWorkspace({
    dom: true,
    docs: { doc: { title: "Plan" } },
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  const release = await releaseFromDirectory(import.meta.dirname);
  await editor.install([release, writer]);
  let page = await editor.mount("org.example.tags.overview");
  const shows = (text: RegExp) =>
    editor.ui.waitFor(() =>
      text.test(page.element.textContent!.replace(/\s+/g, " ")),
    );
  await shows(/No tags yet/);
  const { tags, docs } = editor.plugin(writer.manifest.id).context;
  const ws = { id: "workspace" };
  const tag = await tags.create(ws, { name: "Later" });
  await shows(/Later 0/);
  await docs.updateMeta(ws, "doc", { tags: { add: [tag] } });
  await shows(/Later 1/);

  const plugin = editor.plugin("org.example.tags");
  await plugin.disable();
  assert.equal(page.element.textContent, "");
  page.dispose();
  await plugin.enable();
  page = await editor.mount("org.example.tags.overview");
  await shows(/Later 1/);
});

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
