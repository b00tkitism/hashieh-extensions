import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace } from "@affine-ext/test-kit";

// The kit has the Yjs of npm, without the patch of the app.
const checkout = process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const release = {
  manifest: {
    id: "org.example.undo",
    name: "Undo",
    version: "1.0.0",
    sdkVersion: "1.0.0",
    tier: "stable",
    main: "dist/renderer.js",
    platforms: ["web"],
    capabilities: ["workspace.write"],
  },
  create: () => ({ activate: () => ({}) }),
};
const line = (text) => ({ flavour: "affine:paragraph", text });

for (const who of ["a plugin", "someone else"]) {
  test(`Undo works after ${who} deleted what it had restored`, async (context) => {
    const lab = await createWorkspace({ checkout });
    context.after(() => lab.dispose());
    const [a, b] = await Promise.all(["Nora", "Omid"].map((name) => lab.editor(name)));
    await a.install(release);
    await b.install(release);
    const { doc } = a;
    const note = doc.blocks().find(({ flavour }) => flavour === "affine:note").id;
    const ids = {};
    doc.transact(
      () => {
        for (const text of ["P", "X", "Z", "LATER"]) {
          ids[text] = doc.insertBlock(note, line(text));
        }
      },
      { undo: "none" },
    );
    await lab.sync();
    const order = doc.block(note).children.filter((id) => id !== ids.P);
    const type = (id, text) => doc.transact(() => doc.setText(id, text));
    doc.transact(() => {
      doc.setText(ids.P, "new");
      doc.moveBlock(ids.X, { after: ids.LATER });
    });
    doc.transact(() => doc.deleteBlock(ids.P));
    a.undo();
    // Not what an earlier step had deleted.
    assert.equal(doc.block(ids.P).text, "new");
    type(ids.P, "new text");
    a.undo();
    type(ids.Z, "Z too");
    if (who === "a plugin") {
      doc.transact(() => doc.deleteBlock(ids.P), { undo: "none" });
    } else {
      await lab.sync();
      b.doc.transact(() => b.doc.deleteBlock(ids.P));
    }
    await lab.sync();
    a.undo();
    a.undo();
    await lab.sync();
    for (const editor of [a, b]) {
      assert.deepEqual(editor.doc.block(note).children, order);
      assert.equal(editor.doc.block(ids.P), undefined);
      assert.equal(editor.doc.block(ids.Z).text, "Z");
    }
  });
}
