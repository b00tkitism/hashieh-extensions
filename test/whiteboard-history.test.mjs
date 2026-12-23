import assert from "node:assert/strict";
import { test } from "node:test";
import * as Y from "yjs";
import "fake-indexeddb/auto";
import { build } from "esbuild";
import { autosave, drafts } from "../addons/excalidraw/drafts.ts";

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

function draftFixture() {
  const collections = new Map();
  const current = { id: "w", activeDocId: "d" };
  function open(name) {
    const key = JSON.stringify([current.id, name]);
    if (!collections.has(key)) {
      const items = new Map();
      collections.set(key, {
        async keys() {
          return [...items.keys()];
        },
        async get(key) {
          return structuredClone(items.get(key));
        },
        async entries({ prefix, keys = [...items.keys()] }) {
          // Like the host, let accepted writes finish first.
          await new Promise(setImmediate);
          return keys
            .filter((key) => items.has(key) && key.startsWith(prefix ?? ""))
            .map((key) => ({ key, ...structuredClone(items.get(key)) }));
        },
        async commit(changes) {
          for (const { key, expected } of changes) {
            if (
              expected !== undefined &&
              (items.get(key)?.revision ?? null) !== expected
            ) {
              throw Error("Revision conflict");
            }
          }
          for (const { key, value } of changes) {
            if (value === undefined) {
              items.delete(key);
            } else {
              items.set(key, {
                value: structuredClone(value),
                revision: crypto.randomUUID(),
              });
            }
          }
        },
      });
    }
    return collections.get(key);
  }
  const local = {
    open,
    writer(name, last) {
      const db = open(name);
      return {
        commit: (changes) => db.commit(changes),
        dispose() {
          const batch = last();
          if (batch) {
            void db.commit(batch);
          }
        },
      };
    },
  };
  return { workspaces: { current }, storage: { device: new Map(), local } };
}

test("draft writes are atomic across document closure, account changes, recovery, cancellation and pending saves", async () => {
  const ctx = draftFixture();
  const value = { name: "نقشه", scene: scene([shape("a")]) };
  const written = Promise.withResolvers();
  const a = autosave(ctx, "d", () => value, written.resolve);
  a.changed();
  assert.equal(await written.promise, "Draft saved locally");
  value.scene = scene([shape("a", 22)]);
  a.changed();
  a.close();
  const db = await drafts(ctx, "d");
  const [entry] = await db.list();
  assert.equal(entry.name, value.name);
  assert.equal(await db.get(entry), value.scene);
  const current = ctx.workspaces.current;
  assert.deepEqual(await (await drafts(draftFixture(), "d")).list(), []);
  current.activeDocId = "other";
  await assert.rejects(drafts(ctx, "d"), /active/);
  assert.deepEqual(await (await drafts(ctx, "other")).list(), []);
  current.activeDocId = "d";
  current.id = "other";
  assert.deepEqual(await (await drafts(ctx, "d")).list(), []);
  current.id = "w";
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
  const after = await drafts(ctx, "d");
  assert.deepEqual(await after.list(), []);
  assert.deepEqual(await ctx.storage.local.open("drafts:d").keys(), []);
});

test("slow draft storage coalesces completed gestures and only acknowledges the latest scene", async () => {
  const ctx = draftFixture();
  const db = ctx.storage.local.open("drafts:d");
  const commit = db.commit;
  const ready = Promise.withResolvers();
  const messages = [];
  const captures = [];
  let version = 0;
  db.commit = async (batch) => {
    await ready.promise;
    await commit(batch);
  };
  const session = autosave(
    ctx,
    "d",
    () => {
      captures.push(version);
      return { name: "Board", scene: String(version) };
    },
    (message) => messages.push(message),
  );
  for (version = 1; version <= 50; version++) {
    session.changed();
    session.flush();
  }
  version = 50;
  assert.deepEqual(captures, [1]);
  assert.deepEqual(messages, []);
  ready.resolve();
  await new Promise(setImmediate);
  assert.deepEqual(captures, [1, 50]);
  assert.deepEqual(messages, ["Draft saved locally"]);
  const store = await drafts(ctx, "d");
  const [last] = await store.list();
  assert.equal(await store.get(last), "50");
  session.close(true);
  assert.deepEqual(await store.list(), []);
});

test("a recovery checkpoint waits for acknowledgement and cannot promise a draft after quota failure", async () => {
  const ctx = draftFixture();
  const db = ctx.storage.local.open("drafts:d");
  const commit = db.commit;
  const ready = Promise.withResolvers();
  const messages = [];
  db.commit = async () => {
    await ready.promise;
    throw new DOMException("Full", "QuotaExceededError");
  };
  const session = autosave(
    ctx,
    "d",
    () => ({ name: "A", scene: "final" }),
    (message) => messages.push(message),
  );
  const result = session.checkpoint();
  assert.deepEqual(messages, []);
  ready.resolve();
  assert.equal(await result, false);
  assert.match(messages[0], /unavailable/);
  assert.deepEqual(await db.keys(), []);
  db.commit = commit;
  assert.equal(await session.checkpoint(), true);
  session.close();
  assert.equal(await session.checkpoint(), false);
  const store = await drafts(ctx, "d");
  const [entry] = await store.list();
  assert.equal(await store.get(entry), "final");
});

test("stale recovery and discard cannot replace a draft edited in another window", async () => {
  const ctx = draftFixture();
  let value = "original";
  const session = autosave(
    ctx,
    "d",
    () => ({ name: "Test", scene: value }),
    () => {},
  );
  session.changed();
  session.flush();
  const db = await drafts(ctx, "d");
  const [old] = await db.list();
  value = "newer";
  session.changed();
  session.close();
  await assert.rejects(db.get(old), /changed/);
  await assert.rejects(db.remove(old), /conflict/);
  const [latest] = await db.list();
  assert.equal(await db.get(latest), value);
});

test("recovering in two editors keeps both copies, even after the first retires the original", async () => {
  const ctx = draftFixture();
  const db = await drafts(ctx, "d");
  const create = (scene, report, recovered) =>
    autosave(
      ctx,
      "d",
      () => ({ name: scene, scene }),
      report,
      undefined,
      recovered,
    );
  const initial = create("original", assert.fail);
  initial.changed();
  initial.close();
  const [entry] = await db.list();
  const copies = ["first", "second"].map((scene) => {
    const saved = Promise.withResolvers();
    const editor = create(scene, saved.resolve, entry);
    return { editor, saved };
  });
  for (const { editor, saved } of copies) {
    editor.changed();
    editor.flush();
    assert.equal(await saved.promise, "Draft saved locally");
  }
  const scenes = async () => Promise.all((await db.list()).map(db.get));
  assert.deepEqual(await scenes(), ["first", "second"]);
  copies[0].editor.close(true);
  copies[1].editor.close();
  assert.deepEqual(await scenes(), ["second"]);
});

test("an interrupted cleanup preserves the acknowledged successor and retries retirement on save", async () => {
  const ctx = draftFixture();
  const db = await drafts(ctx, "d");
  const initial = autosave(
    ctx,
    "d",
    () => ({ name: "Original", scene: "old" }),
    assert.fail,
  );
  initial.changed();
  initial.close();
  const [entry] = await db.list();
  const collection = ctx.storage.local.open("drafts:d");
  const commit = collection.commit;
  const message = Promise.withResolvers();
  collection.commit = async (changes) => {
    if (changes.some((item) => item.expected === entry.revision)) {
      throw Error("Cleanup interrupted");
    }
    return commit(changes);
  };
  const recovered = autosave(
    ctx,
    "d",
    () => ({ name: "Copy", scene: "new" }),
    message.resolve,
    undefined,
    entry,
  );
  recovered.changed();
  recovered.flush();
  assert.match(await message.promise, /older draft/);
  assert.deepEqual(await Promise.all((await db.list()).map(db.get)), [
    "old",
    "new",
  ]);
  collection.commit = commit;
  recovered.saved(undefined);
  recovered.close();
  assert.deepEqual(await db.list(), []);
});

test("legacy scenes survive quota failure and are retired only after the new copy is acknowledged", async () => {
  const ctx = draftFixture();
  const account = crypto.randomUUID();
  ctx.storage.device.set("draftScope", account);
  const meta = { id: crypto.randomUUID(), name: "Previous", updated: 100 };
  const key = [account, "w", "d", meta.id];
  await new Promise((resolve, reject) => {
    const request = indexedDB.open("ir.abnoos.excalidraw.drafts", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("drafts");
      request.result.createObjectStore("scenes");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(["drafts", "scenes"], "readwrite");
      tx.objectStore("drafts").put(meta, key);
      tx.objectStore("scenes").put("old", key);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
  const db = await drafts(ctx, "d");
  const [entry] = await db.list();
  assert.equal(await db.get(entry), "old");
  const other = draftFixture();
  other.storage.device.set("draftScope", crypto.randomUUID());
  assert.deepEqual(await (await drafts(other, "d")).list(), []);
  const storage = ctx.storage.local.open("drafts:d");
  const commit = storage.commit;
  storage.commit = async () => {
    throw new DOMException("Full", "QuotaExceededError");
  };
  const failure = Promise.withResolvers(),
    success = Promise.withResolvers();
  const session = autosave(
    ctx,
    "d",
    () => ({ name: "New", scene: "new" }),
    (message) =>
      message.includes("unavailable") ? failure.resolve() : success.resolve(),
    undefined,
    entry,
  );
  session.changed();
  session.flush();
  await failure.promise;
  assert.equal(await db.get(entry), "old");
  storage.commit = commit;
  session.flush();
  await success.promise;
  session.close();
  const list = await db.list();
  assert.equal(list.length, 1);
  assert(list[0].revision);
  assert.equal(await db.get(list[0]), "new");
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
  const ctx = draftFixture();
  const base = { id: "a", caption: "Test", sourceId: "old", heads: ["one"] };
  const next = { ...base, sourceId: "new", heads: ["two"] };
  const snapshot = () => ({ name: "Test", scene: scene([shape("a")]) });
  const local = autosave(ctx, "d", snapshot, () => {}, base);
  local.changed();
  local.flush();
  local.saved(next);
  const db = await drafts(ctx, "d");
  assert.deepEqual(await db.list(), []);
  local.changed();
  local.close();
  await new Promise(setImmediate);
  const [recovered] = await db.list();
  assert.deepEqual(recovered.original, next);
  assert.equal(await db.get(recovered), snapshot().scene);
});
