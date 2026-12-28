// The Block index and Linked blocks plugins as they ship, in the kit: real
// notes, scanner, storage and dependency order instead of hand-made mocks.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

import { packagePlugin } from "../../packages/cli/build.mjs";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const sdk = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const index = "ir.abnoos.block-index";
const linked = "ir.abnoos.linked";
let folder;
let releases;

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "kit-first-party-"));
  releases = [];
  // Listed in the other order than they start.
  for (const name of ["linked-blocks", "block-index"]) {
    const { id } = await packagePlugin(join(sdk, "plugins", name), folder);
    releases.push(await releaseFromDirectory(join(folder, id)));
  }
});
after(() => rm(folder, { recursive: true, force: true }));

const docs = {
  doc: { title: "Today", paragraphs: { one: "An answer #research" } },
  plan: {
    title: "Plan",
    paragraphs: { two: "((one)) #research #work/design" },
    state: "closed",
  },
  late: {
    title: "Late",
    paragraphs: { three: "#research ((one))" },
    state: "missing",
  },
  old: { title: "Old", paragraphs: { four: "#research" }, trashed: true },
};

const tagged = async (exports) =>
  (await exports.tagged("research"))
    .map(({ doc, id }) => `${doc}/${id}`)
    .sort();

/** The index follows the changes of notes a moment later. */
async function settled(read, expected) {
  let found;
  for (let i = 0; i < 100; i++) {
    found = await read();
    if (JSON.stringify(found) === JSON.stringify(expected)) break;
    await new Promise((done) => setTimeout(done, 20));
  }
  assert.deepEqual(found, expected);
}

async function lab(t) {
  const workspace = await createWorkspace({ checkout, dom: true, docs });
  t.after(() => workspace.dispose());
  const editor = await workspace.editor("A");
  await editor.install(releases);
  return { workspace, editor, search: editor.plugin(index).exports };
}

test("Block index finds tags and backlinks in closed notes, and follows their arrival and Trash", async (t) => {
  const { editor, search } = await lab(t);
  assert.equal(editor.plugin(linked).status, "active");
  await settled(() => tagged(search), ["doc/one", "plan/two"]);
  assert.deepEqual(
    (await search.backlinks("one", 50, 0, "doc")).map(({ doc }) => doc),
    ["plan"],
  );
  const tags = JSON.stringify(await search.tags());
  assert.match(tags, /research/);
  assert.match(tags, /work\/design/);

  editor.docs.deliver("late");
  await settled(() => tagged(search), ["doc/one", "late/three", "plan/two"]);
  editor.docs.trash("plan");
  await settled(() => tagged(search), ["doc/one", "late/three"]);
  editor.docs.restore("plan");
  editor.docs.setReadable("late", false);
  await settled(() => tagged(search), ["doc/one", "plan/two"]);
});

test("Linked blocks tags the selected line, and the index of both editors finds it", async (t) => {
  const { workspace, editor, search } = await lab(t);
  const other = await workspace.editor("B");
  await other.install(releases);
  editor.select({ id: "one", offset: 0, length: 2 });
  const command = editor.runCommand("linked.tag", "more");
  await editor.ui.waitFor(() => editor.ui.panels().length);
  editor.ui.fill("Tag", "kit");
  editor.ui.click("OK");
  await command;
  assert.match(editor.doc.block("one").text, /#kit/);
  await workspace.sync();
  await settled(
    async () =>
      (await other.plugin(index).exports.tagged("kit")).map(({ id }) => id),
    ["one"],
  );
  assert.equal((await search.tagged("kit")).length, 1);
});

test("Linked blocks cannot run without Block index", async (t) => {
  const { editor } = await lab(t);
  await editor.plugin(index).disable();
  // It has block types, so the app unloads it at the next reload.
  assert.equal(editor.plugin(linked).status, "pending reload");
  await editor.restart();
  assert.equal(editor.plugin(linked).status, "disabled");
  await editor.plugin(index).enable();
  await editor.plugin(linked).enable();
  assert.equal(editor.plugin(linked).status, "active");
});
