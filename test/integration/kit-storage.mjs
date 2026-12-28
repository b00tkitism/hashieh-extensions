import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace } from "@hashieh-ext/test-kit";

const checkout = process.argv[2] ?? "../affine";
const release = {
  manifest: {
    id: "org.example.storage",
    name: "Storage",
    version: "1.0.0",
    sdkVersion: "1.0.0",
    tier: "stable",
    main: "dist/renderer.js",
    platforms: ["web"],
    capabilities: ["storage", "workspace.write"],
  },
  create: () => ({ activate: () => ({}) }),
};

test("values of a user reach only the devices of that user", async (context) => {
  const lab = await createWorkspace({ checkout });
  context.after(() => lab.dispose());
  const [laptop, phone, other] = await Promise.all(
    ["Nora", "Nora", "Omid"].map(async (name) => {
      const editor = await lab.editor(name);
      await editor.install(release);
      return editor;
    }),
  );
  const { env, storage } = laptop.context;
  for (const feature of ["user-storage", "storage-transactions", "shared-text"]) {
    assert(env.supports(feature));
  }
  const events = [];
  phone.context.storage.user.onDidChange((...event) => events.push(event));
  storage.user.transact(() => {
    storage.user.set("page", 3);
    storage.user.set("line", 8);
  });
  phone.context.storage.user.set("theme", "dark");
  await lab.sync();
  await lab.sync();
  assert.deepEqual(phone.context.storage.user.entries(), {
    page: 3,
    line: 8,
    theme: "dark",
  });
  assert.deepEqual(events.at(-1), [["page", "line"], { local: false }]);
  assert.equal(storage.user.get("theme"), "dark");
  assert.deepEqual(other.context.storage.user.entries(), {});
  await laptop.restart();
  assert.equal(laptop.context.storage.user.get("page"), 3);
});

test("two people write one text at the same time", async (context) => {
  const lab = await createWorkspace({ checkout });
  context.after(() => lab.dispose());
  const [a, b] = await Promise.all(["Nora", "Omid"].map((name) => lab.editor(name)));
  await a.install(release);
  await b.install(release);
  const texts = [a, b].map((editor) => editor.doc.sharedText("first", "caption"));
  a.doc.transact(() => texts[0].set("one two"));
  await lab.sync();
  await lab.sync();
  a.doc.transact(() => texts[0].set("zero one two"));
  b.doc.transact(() => texts[1].set("one two three"));
  await lab.sync();
  await lab.sync();
  assert.deepEqual(
    texts.map((text) => text.value),
    ["zero one two three", "zero one two three"],
  );
  a.undo();
  assert.equal(texts[0].value, "one two three");
});
