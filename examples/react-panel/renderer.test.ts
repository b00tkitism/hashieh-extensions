import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

test("the outline follows the note and keeps what was typed", async (t) => {
  const heading = {
    flavour: "affine:paragraph" as const,
    props: { type: "h1" as const },
  };
  const lab = await createWorkspace({ dom: true });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  const release = await releaseFromDirectory(import.meta.dirname);
  await editor.install([release, writer]);
  const { docs } = editor.plugin(writer.manifest.id).context;
  const doc = await docs.get({ id: "workspace" }, "doc");
  doc.transact(() => {
    const note = doc.blocks().find((block) => block.flavour === "affine:note")!;
    doc.insertBlock(note.id, { ...heading, text: "Heat" });
  });
  const panel = await editor.mount("doc.sidebar");
  const titles = () =>
    [...panel.element.querySelectorAll("li")].map((item) => item.textContent);
  const shows = (expected: string[]) =>
    editor.ui.waitFor(() => titles().join() === expected.join());
  await shows(["Heat"]);
  const input = panel.element.querySelector("input")!;
  input.value = "hea";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  panel.update({ docId: "other" });
  await shows([]);
  assert.ok(panel.element.querySelector("input") === input);
  assert.equal(input.value, "hea");
  panel.update({ docId: "doc" });
  await shows(["Heat"]);
  await editor.plugin("org.example.outline").disable();
  assert.equal(panel.element.textContent, "");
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
