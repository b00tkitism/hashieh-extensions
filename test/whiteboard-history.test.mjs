import assert from "node:assert/strict";
import { test } from "node:test";
import * as Y from "yjs";
import "fake-indexeddb/auto";
import { build } from "esbuild";
import { autosave, draftScope, drafts } from "../addons/excalidraw/drafts.ts";

async function load(file) {
  const { outputFiles } = await build({
    entryPoints: [`addons/excalidraw/${file}.ts`],
    format: "esm",
    bundle: true,
    write: false,
  });
  return import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].contents).toString("base64")
  );
}

const { history, replay, prepareRevision } = await load("history");
const { uploadLabel } = await load("recovery");
const shape = (id, x = 1) => ({
  id,
  type: "rectangle",
  x,
  y: 1,
  width: 10,
  height: 15,
});
const scene = (elements, files = {}) =>
  JSON.stringify({ type: "excalidraw", version: 2, elements, files });
const source = (doc) => doc.getMap("ext:ir.abnoos.excalidraw:board");
const data = async (records, heads = history(records).heads) =>
  JSON.parse(await replay(records, heads));

test("blank, drawn and cleared versions remain independently recoverable", async () => {
  const records = source(new Y.Doc());
  const blank = scene([]);
  const first = await prepareRevision(blank);
  first.write(records, "empty", "Ideas");
  const drawn = scene([shape("box")]);
  const added = await prepareRevision(drawn, {
    heads: [first.id],
    scene: blank,
    source: "empty",
    name: "Ideas",
  });
  added.write(records, "drawing", "Ideas");
  const cleared = await prepareRevision(blank, {
    heads: [added.id],
    scene: drawn,
    source: "drawing",
    name: "Ideas",
  });
  cleared.write(records, "empty", "Ideas");
  assert.deepEqual((await data(records)).elements, []);
  assert.deepEqual((await data(records, [added.id])).elements, [shape("box")]);
  assert.deepEqual((await data(records, [first.id])).elements, []);
  assert.deepEqual(history(records).heads, [cleared.id]);
});

test("two offline saves merge disjoint edits, deletion and additions, preserving both original revisions", async () => {
  const initial = scene([shape("a"), shape("b"), shape("c")]);
  const base = {
    scene: initial,
    heads: [],
    source: "legacy",
    name: "Original",
  };
  const updates = [];
  for (const [id, changes] of [
    ["left", [shape("a", 10), shape("b"), shape("d")]],
    ["right", [shape("a"), shape("b", 30), shape("c"), shape("e")]],
  ]) {
    const doc = new Y.Doc();
    const commit = await prepareRevision(scene(changes), base);
    doc.transact(() => commit.write(source(doc), id, id));
    updates.push(Y.encodeStateAsUpdate(doc));
  }
  for (const order of [updates, updates.toReversed()]) {
    const merged = new Y.Doc();
    for (const update of order) {
      Y.applyUpdate(merged, update);
    }
    const records = source(merged);
    const { heads, revisions } = history(records);
    assert.equal(heads.length, 2);
    assert.equal(revisions.size, 3);
    const combined = await data(records);
    assert.deepEqual(
      combined.elements.toSorted((a, b) => a.id.localeCompare(b.id)),
      [shape("a", 10), shape("b", 30), shape("d"), shape("e")],
    );
    assert.equal((await data(records, ["original:legacy"])).elements.length, 3);
    for (const head of heads) {
      const restored = await data(records, [head]);
      assert.equal(
        restored.elements.length,
        revisions.get(head).name === "left" ? 3 : 4,
      );
    }
    const merge = await prepareRevision(JSON.stringify(combined), {
      ...base,
      heads,
      scene: JSON.stringify(combined),
    });
    merge.write(records, "new", "Merged");
    assert.equal(history(records).heads.length, 1);
    assert.deepEqual(await data(records), combined);
    assert.deepEqual(
      records.get("changes:" + history(records).heads[0]).put,
      [],
    );
  }
});

test("same-shape conflicts converge deterministically and both branches are recoverable", async () => {
  const base = {
    scene: scene([shape("a")]),
    heads: [],
    name: "Original",
    source: "before",
  };
  const records = source(new Y.Doc());
  for (const x of [24, 36]) {
    (await prepareRevision(scene([shape("a", x)]), base)).write(
      records,
      String(x),
      "A",
    );
  }
  const { heads } = history(records);
  assert.deepEqual(
    await data(records, heads),
    await data(records, heads.toReversed()),
  );
  const restored = await Promise.all(
    heads.map(async (id) => (await data(records, [id])).elements[0].x),
  );
  assert.deepEqual(restored.sort(), [24, 36]);
  records.set(`revision:${heads[0]}`, {
    ...records.get(`revision:${heads[0]}`),
    parents: [heads[0]],
  });
  await assert.rejects(replay(records, heads), /Invalid/);
});

test("revisions store only changed shapes and deduplicate image bytes even across file IDs", async () => {
  const image = (id) => ({ ...shape(id), fileId: id, type: "image" });
  const file = (id) => ({ id, dataURL: "data:image/png;base64,AAAA" });
  const files = { a: file("a"), b: file("b") };
  const first = scene([image("a"), image("b"), shape("c")], files);
  const records = source(new Y.Doc());
  (await prepareRevision(first)).write(records, "key", "Image");
  const next = scene([image("a"), image("b"), shape("c", 44)], files);
  (
    await prepareRevision(next, {
      heads: history(records).heads,
      scene: first,
      source: "key",
      name: "Image",
    })
  ).write(records, "second", "Image");
  const rev = history(records).heads[0];
  assert.equal(
    [...records.keys()].filter((k) => k.startsWith("image:")).length,
    1,
  );
  assert.deepEqual(records.get(`changes:${rev}`).put, [shape("c", 44)]);
  assert.deepEqual((await data(records)).files, files);
});

test("draft writes are atomic across document closure, account changes, recovery, cancellation and pending saves", async () => {
  const device = new Map();
  const ctx = {
    workspaces: { current: { id: "w", activeDocId: "d" } },
    storage: { device },
  };
  const scope = draftScope(ctx, "d");
  const value = { name: "نقشه", scene: scene([shape("a")]) };
  const written = Promise.withResolvers();
  const a = autosave(ctx, "d", () => value, written.resolve);
  a.changed();
  assert.equal(await written.promise, "Draft saved locally");
  value.scene = scene([shape("a", 22)]);
  a.changed();
  a.close();
  const db = await drafts(scope);
  const [entry] = await db.list();
  assert.equal(entry.name, value.name);
  assert.equal(await db.get(entry.id), value.scene);
  for (const key of [
    [scope[0], "w", "other"],
    [scope[0], "other", "d"],
    ["other", "w", "d"],
  ]) {
    const other = await drafts(key);
    assert.equal(await other.get(entry.id), undefined);
    assert.deepEqual(await other.list(), []);
    other.close();
  }
  const b = autosave(
    ctx,
    "d",
    () => value,
    () => {},
    undefined,
    entry,
  );
  b.changed();
  b.flush();
  b.close(true);
  // Open the next connection after the queued write and removal.
  const after = await drafts(scope);
  assert.deepEqual(await after.list(), []);
  after.close();
  db.close();
});

test("the sync badge needs a receipt and gives failures and pending transfers precedence", () => {
  assert.match(uploadLabel({}), /unconfirmed/);
  assert.equal(uploadLabel({ confirmed: true }), "Synced");
  assert.match(
    uploadLabel({ confirmed: true, needUpload: true }),
    /unconfirmed/,
  );
  assert.match(
    uploadLabel({ confirmed: true, errorMessage: "quota" }),
    /Failed.*quota/,
  );
  assert.equal(uploadLabel({ uploading: true }), "Syncing");
});

test("a live checkpoint removes its queued draft and rebases subsequent edits", async () => {
  const ctx = {
    workspaces: { current: { id: "w", activeDocId: "d" } },
    storage: { device: new Map() },
  };
  const scope = draftScope(ctx, "d");
  const base = { id: "a", caption: "Test", sourceId: "old", heads: ["one"] };
  const next = { ...base, sourceId: "new", heads: ["two"] };
  const snapshot = () => ({ name: "Test", scene: scene([shape("a")]) });
  const local = autosave(ctx, "d", snapshot, () => {}, base);
  local.changed();
  local.flush();
  local.saved(next);
  const db = await drafts(scope);
  try {
    assert.deepEqual(await db.list(), []);
    local.changed();
    local.close();
    await new Promise(setImmediate);
    const [recovered] = await db.list();
    assert.deepEqual(recovered.original, next);
    assert.equal(await db.get(recovered.id), snapshot().scene);
  } finally {
    db.close();
  }
});
