import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace } from "@hashieh-ext/test-kit";

// The kit has the Yjs of npm, without the patch of the app, but its Undo.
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

/** Two people with a note, and a line in it that neither can undo. */
async function openLine(context, text) {
  const lab = await createWorkspace({ checkout });
  context.after(() => lab.dispose());
  const [a, b] = await Promise.all(["Nora", "Omid"].map((name) => lab.editor(name)));
  await a.install(release);
  await b.install(release);
  const { doc } = a;
  const note = doc.blocks().find(({ flavour }) => flavour === "affine:note").id;
  let id, other;
  doc.transact(
    () => {
      id = doc.insertBlock(note, line(text));
      other = doc.insertBlock(note, line("Z"));
    },
    { undo: "none" },
  );
  await lab.sync();
  return {
    ...{ lab, a, b, doc, note, id, other },
    text: () => doc.block(id)?.text,
    /** Each is one step. */
    write: (text) => doc.transact(() => doc.setText(id, text)),
    remove: (editor = a) => editor.doc.transact(() => editor.doc.deleteBlock(id)),
  };
}

test("Undo of a deleted line restores all of its text", async (context) => {
  const { a, text, write, remove } = await openLine(context, "12");
  write("1xyz2");
  write("1xyz");
  a.undo();
  remove();
  a.undo();
  assert.equal(text(), "1xyz2");
});

test("Undo removes all of a text that was erased, restored and split", async (context) => {
  const { a, text, write } = await openLine(context, "[]");
  write("[abc]");
  write("[]");
  a.undo();
  write("[aXbc]");
  a.undo();
  assert.equal(text(), "[abc]");
  a.undo();
  assert.equal(text(), "[]");
});

test("Undo restores letters in their old order in a line that came back", async (context) => {
  const { a, text, write, remove } = await openLine(context, "P12");
  write("P1");
  remove();
  a.undo();
  write("1");
  a.undo();
  a.undo();
  assert.equal(text(), "P12");
});

test("Undo restores a line that two people had deleted", async (context) => {
  const { lab, a, b, doc, note, id, other, write, remove } = await openLine(context, "P");
  remove();
  remove(b);
  await lab.sync();
  b.undo();
  await lab.sync();
  remove();
  a.undo();
  write("P changed");
  a.undo();
  doc.transact(() => doc.setText(other, "Z changed"));
  doc.transact(() => doc.deleteBlock(id), { undo: "none" });
  a.undo();
  a.undo();
  await lab.sync();
  for (const editor of [a, b]) {
    assert.equal(editor.doc.block(id)?.text, "P");
    assert(editor.doc.block(note).children.includes(id));
  }
});

test("Undo brings back what was taken out of a frame, and leaves what others did", async (context) => {
  const lab = await createWorkspace({ checkout, canvas: true });
  context.after(() => lab.dispose());
  const [a, b] = await Promise.all(["Nora", "Omid"].map((name) => lab.editor(name)));
  const withContext = { ...release, create: () => ({ activate: (ctx) => ({ ctx }) }) };
  const canvases = new Map();
  for (const editor of [a, b]) {
    await editor.install(withContext);
    canvases.set(editor, await editor.exports.ctx.canvas.open());
  }
  const canvasOf = (editor) => canvases.get(editor);
  const canvas = canvasOf(a);
  const step = (fn, editor = a) => editor.doc.transact(() => fn(canvasOf(editor), editor.doc));
  let one, two, frame;
  a.doc.transact(
    () => {
      const add = (element) => canvas.insertElement(a.doc, element);
      one = add({ kind: "shape", shape: "rect", bounds: [0, 0, 50, 50] });
      two = add({ kind: "shape", shape: "rect", bounds: [90, 0, 50, 50] });
      frame = add({ kind: "frame", bounds: [0, 0, 300, 300], children: [one, two] });
    },
    { undo: "none" },
  );
  await lab.sync();
  const put = (children, editor) =>
    step((canvas, doc) => canvas.updateElement(doc, frame, { kind: "frame", children }), editor);
  const both = async (expected) => {
    await lab.sync();
    for (const editor of [a, b]) {
      assert.deepEqual([...canvasOf(editor).element(frame).children].sort(), expected.sort());
    }
  };
  put([two]);
  put([one, two]);
  a.undo();
  step((canvas, doc) =>
    canvas.updateElement(doc, two, { kind: "shape", bounds: [95, 0, 50, 50] }),
  );
  a.undo();
  await both([two]);
  a.undo();
  await both([one, two]);

  // Someone else puts it back and takes it out again.
  put([two]);
  await lab.sync();
  put([one, two], b);
  put([two], b);
  await lab.sync();
  a.undo();
  await both([two]);
});
