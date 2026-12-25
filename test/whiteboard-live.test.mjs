import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { build } from "esbuild";
import * as Y from "yjs";

const { outputFiles } = await build({
  entryPoints: ["addons/excalidraw/live.ts"],
  format: "esm",
  bundle: true,
  write: false,
});
const { collaborate, hasLivePeers } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);
const tick = () => new Promise(setImmediate);
const key = (id) => `live:shape:remote:${id}`;
const shape = (id, version = 1) => ({
  id,
  type: "rectangle",
  x: version,
  y: 1,
  width: 10,
  height: 15,
  version,
  versionNonce: 30 + version,
});

function fixture(t) {
  const spaceDoc = new Y.Doc();
  t.after(() => spaceDoc.destroy());
  const field = "ir.abnoos.excalidraw";
  const records = spaceDoc.getMap(`ext:${field}:board`);
  const legacy = new Y.Map();
  spaceDoc.getMap(`ext:${field}`).set("board", legacy);
  const events = new EventEmitter();
  const awareness = new EventEmitter();
  const self = {};
  const peers = new Map([[1, self]]);
  const canvas = {
    docId: "doc",
    workspaceId: "workspace",
    active: true,
    contains: () => true,
    locked: () => false,
  };
  const board = { id: "board", caption: "Excalidraw: Test", sourceId: "png" };
  const reads = [];
  const transactions = [];
  const map = (source) => ({
    get(k) {
      reads.push(k);
      return structuredClone(source.get(k));
    },
    set: (k, value) => source.set(k, structuredClone(value)),
    delete: (k) => source.delete(k),
    keys: () => [...source.keys()],
  });
  const doc = {
    id: canvas.docId,
    canWrite: true,
    image: () => ({ ...board, bounds: [0, 0, 10, 10] }),
    presence: {
      peers(boardId) {
        return [...peers]
          .filter(
            ([key, user]) => key !== 1 && user[field]?.blockId === boardId,
          )
          .map(([key, user]) => ({
            id: String(key),
            name: user.user?.name ?? `Editor ${key}`,
            data: user[field],
          }));
      },
      join(boardId, fn) {
        const known = new Set();
        const notify = () => {
          const current = this.peers(boardId);
          for (const { id } of current) {
            known.add(id);
          }
          for (const id of known) {
            const state = peers.get(Number(id))?.[field];
            if (
              state === null ||
              (state?.blockId && state.blockId !== boardId)
            ) {
              known.delete(id);
            }
          }
          fn({
            peers: current,
            disconnected: [...known]
              .filter(
                (id) => !peers.has(Number(id)) || !peers.get(Number(id))[field],
              )
              .map((id) => ({ id, name: `Editor ${id}`, since: Date.now() })),
          });
        };
        const update = (data) => {
          self[field] = { blockId: boardId, ...data };
        };
        const controller = new AbortController();
        awareness.on("change", notify);
        update({});
        notify();
        return {
          update,
          signal: controller.signal,
          forget(id) {
            known.delete(id);
            queueMicrotask(notify);
          },
          active: true,
          dispose() {
            self[field] = null;
            awareness.off("change", notify);
            controller.abort("disposed");
          },
        };
      },
    },
    watchRecords(_, fn) {
      const collect = (event) =>
        fn({ keys: [...event.keysChanged], reset: false });
      const refresh = () => fn({ keys: [], reset: true });
      records.observe(collect);
      legacy.observe(refresh);
      return {
        dispose() {
          records.unobserve(collect);
          legacy.unobserve(refresh);
        },
      };
    },
    records: () => ({
      ...map(records),
      keys: () => [...new Set([...records.keys(), ...legacy.keys()])],
      get: (k) => map(records.has(k) ? records : legacy).get(k),
    }),
    transact: (cb, options) => {
      transactions.push(options);
      spaceDoc.transact(cb);
    },
    onDidChange(cb) {
      events.on("change", cb);
      return { dispose: () => events.off("change", cb) };
    },
  };
  const ctx = {
    signal: new AbortController().signal,
    workspaces: { current: { id: "workspace", activeDocId: "doc" } },
  };
  const received = [],
    errors = [],
    presence = [],
    labels = [];
  const shapes = new Map();
  const files = {};
  const editor = {
    fit: () => {},
    isEditing: () => false,
    isEditingElement: () => false,
    onEditEnd(cb) {
      events.on("end", cb);
      return () => events.off("end", cb);
    },
    elements: () => [...shapes.values()],
    files: () => files,
    participants: (people) => presence.push(people),
    onPointer(cb) {
      events.on("pointer", cb);
      return () => events.off("pointer", cb);
    },
    onEdit(cb) {
      events.on("edit", cb);
      return () => events.off("edit", cb);
    },
    receive(elements, images) {
      received.push(elements.map((s) => s.id));
      for (const element of elements) {
        shapes.set(element.id, element);
      }
      for (const image of images) {
        files[image.id] = image;
      }
    },
  };
  function join() {
    const live = collaborate(
      ctx,
      doc,
      canvas,
      board,
      editor,
      () => true,
      (label) => labels.push(label),
      (e) => errors.push(e),
    );
    t.after(() => live.dispose());
    return live;
  }
  const notify = () =>
    events.emit("change", { changed: ["board"], removed: [] });
  return {
    join,
    canvas,
    editor,
    doc,
    records,
    legacy,
    received,
    errors,
    reads,
    transactions,
    files,
    shapes,
    awareness,
    peers,
    self,
    events,
    notify,
    presence,
    labels,
    field,
  };
}

test("opening a board shares presence, fits pending changes and never republishes the opening scene", async (t) => {
  for (const restored of [false, true]) {
    const { join, records, legacy, editor, shapes, self, events, field } =
      fixture(t);
    let fits = 0;
    editor.fit = () => fits++;
    shapes.set("existing", shape("existing"));
    const data = restored ? legacy : records;
    data.set(key("box"), shape("box"));
    data.set(key("gone"), { ...shape("gone", 2), isDeleted: true });
    const view = join();
    assert.equal(fits, 1);
    assert.equal(shapes.get("box").x, 1);
    assert.equal(shapes.get("gone").isDeleted, true);
    assert.equal(self[field].blockId, "board");
    view.flush();
    assert.equal(data.size, 2);
    await view.pause();
    data.set(key("box"), shape("box", 3));
    assert.equal(shapes.get("box").x, 1);
    assert.throws(() => view.finish(), /arrived during save/);
    assert.equal(data.size, 2);
    view.resume();
    await tick();
    assert.equal(shapes.get("box").x, 3);
    assert.equal(fits, 1);
    view.dispose();
    assert.equal(self[field], null);
    assert.deepEqual(events.eventNames(), []);
  }
});

test("invalid opening records cannot publish presence or start a partial session", (t) => {
  const { join, records, self, field, events, awareness } = fixture(t);
  records.set(key("bad"), { ...shape("bad"), height: null });
  assert.throws(join, /Invalid drawing element/);
  assert.equal(self[field], undefined);
  assert.deepEqual(events.eventNames(), []);
  assert.deepEqual(awareness.eventNames(), []);
  assert.equal(records.size, 1);
});

test("the first visible point gets the first write; drag updates coalesce and Leave flushes", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { join, editor, records, events, shapes, transactions } = fixture(t);
  editor.isEditing = () => true;
  const live = join();
  const move = (version, width, height) => {
    shapes.set("box", { ...shape("box", version), width, height });
    events.emit("edit");
  };
  move(1, 0, 0);
  t.mock.timers.tick(1);
  assert.equal(records.size, 0);
  move(2, 0, 10);
  t.mock.timers.tick(1);
  const [key] = records.keys();
  assert.equal(records.get(key).version, 2);
  move(3, 10, 10);
  move(4, 20, 10);
  t.mock.timers.tick(1);
  assert.equal(records.get(key).version, 2);
  await live.pause();
  assert.equal(records.get(key).version, 4);
  assert.equal(records.size, 1);
  // A long stroke must not push the user's steps out of the note's history.
  assert.deepEqual(transactions, [{ undo: "none" }, { undo: "none" }]);
});

test("the final point bypasses the drag timer and leaves no duplicate write", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { join, events, shapes, records } = fixture(t);
  const live = join();
  let writes = 0;
  records.observe(() => writes++);
  shapes.set("box", shape("box"));
  live.flush();
  for (const version of [2, 3, 4]) {
    shapes.set("box", shape("box", version));
    events.emit("edit");
  }
  assert.equal(writes, 1);
  events.emit("end");
  assert.equal(writes, 2);
  assert.equal([...records.values()][0].version, 4);
  t.mock.timers.tick(100);
  assert.equal(writes, 2);
});

test("the next stroke never waits out the preceding gesture's throttle", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { join, events, shapes, records, editor } = fixture(t);
  editor.isEditing = () => true;
  join();
  const writes = [];
  records.observe((event) => {
    for (const key of event.keysChanged) {
      const { id, version } = records.get(key);
      writes.push([id, version]);
    }
  });
  const move = (id, version) => {
    shapes.set(id, shape(id, version));
    events.emit("edit");
    t.mock.timers.tick(1);
  };
  move("a", 1);
  move("a", 2);
  events.emit("end");
  move("b", 1);
  move("b", 2);
  move("b", 3);
  assert.deepEqual(writes, [
    ["a", 1],
    ["a", 2],
    ["b", 1],
  ]);
  events.emit("end");
  t.mock.timers.tick(100);
  assert.deepEqual(writes.slice(3), [["b", 3]]);
});

test("the host owns idle renewal and the plugin cancels pointer delivery on Leave", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { join, events, self, field, records, errors } = fixture(t);
  const live = join();
  const initial = structuredClone(self[field]);
  t.mock.timers.tick(1000);
  assert.deepEqual(self[field], initial);
  assert.equal(self[field].blockId, "board");
  const pointer = { x: 5, y: 7, tool: "pointer" };
  events.emit("pointer", { pointer, button: "up" });
  t.mock.timers.tick(33);
  for (let i = 0; i < 4; i++) {
    const previous = structuredClone(self[field]);
    t.mock.timers.tick(10000);
    assert.deepEqual(self[field], previous);
    assert.deepEqual(self[field].pointer, pointer);
    assert.equal(self[field].button, "up");
    assert.equal(self[field].blockId, "board");
  }
  assert.equal(records.size, 0);
  events.emit("pointer", { pointer, button: "down" });
  live.dispose();
  t.mock.timers.tick(60000);
  assert.equal(self[field], null);
  assert.deepEqual(errors, []);
});

test("managed sessions avoid duplicate pulses and cannot checkpoint after losing ownership", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { join, doc, events, field, self } = fixture(t);
  const original = doc.presence.join;
  let session;
  doc.presence.join = function (...args) {
    session = original.apply(this, args);
    session.active = true;
    return session;
  };
  const live = join();
  assert(live.alone());
  events.emit("pointer", { pointer: { x: 2, y: 1 }, button: "down" });
  t.mock.timers.tick(33);
  const before = self[field];
  assert.equal(before.button, "down");
  t.mock.timers.tick(41000);
  assert.equal(self[field], before);
  session.active = false;
  assert(!live.alone());
  live.dispose();
});

test("a revoked presence session cannot keep announcing itself", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { join, doc, errors, events } = fixture(t);
  const original = doc.presence.join;
  let attempts = 0;
  doc.presence.join = function (...args) {
    const session = original.apply(this, args);
    session.update = () => {
      attempts++;
      throw Error("Presence session closed");
    };
    return session;
  };
  const live = join();
  events.emit("pointer", { pointer: { x: 2, y: 1 }, button: "down" });
  t.mock.timers.tick(33);
  assert.equal(live.alone(), false);
  events.emit("pointer", { pointer: { x: 5, y: 7 }, button: "down" });
  t.mock.timers.tick(10000);
  assert.equal(attempts, 1);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /session closed/);
});

test("remote changes to an actively edited shape survive release, pause and deferred deletion", async (t) => {
  const { join, editor, records, shapes, events, received, errors } =
    fixture(t);
  shapes.set("a", shape("a"));
  const live = join();
  editor.isEditingElement = (id) => id === "a";
  records.set(key("a"), shape("a", 3));
  records.set(key("b"), shape("b", 2));
  await tick();
  assert.deepEqual(received, [["b"]]);
  assert.equal(shapes.get("a").version, 1);
  await assert.rejects(live.pause(), /Finish editing/);
  assert.throws(() => live.finish(), /arrived during save/);
  records.set(key("a"), { ...shape("a", 5), isDeleted: true });
  await tick();
  editor.isEditingElement = () => false;
  events.emit("end");
  await tick();
  assert.deepEqual(received, [["b"], ["a"]]);
  assert.equal(shapes.get("a").isDeleted, true);
  await live.pause();
  assert.equal(records.size, 2);
  assert.equal(typeof live.finish(), "function");
  assert.deepEqual(errors, []);
});

test("a session that the host ends clears the cursors and is no longer live", (t) => {
  const { join, doc, awareness, peers, field, presence, labels } = fixture(t);
  const original = doc.presence.join;
  let session;
  doc.presence.join = function (...args) {
    return (session = original.apply(this, args));
  };
  const live = join();
  peers.set(2, { [field]: { blockId: "board" } });
  awareness.emit("change", { added: [2], updated: [], removed: [] });
  assert.equal(presence.at(-1).length, 1);
  session.dispose();
  assert.deepEqual(presence.at(-1), []);
  assert.equal(labels.at(-1), "Live ended");
  assert.equal(live.alone(), false);
  live.dispose();
  assert.equal(labels.at(-1), "Live ended");
});

test("only the user can stop waiting for someone, and only after a minute", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const { join, awareness, peers, field } = fixture(t);
  const live = join();
  peers.set(2, { [field]: { blockId: "board" } });
  awareness.emit("change", { added: [2], updated: [], removed: [] });
  assert.deepEqual(live.absent(), []);
  live.release();
  assert.equal(live.alone(), false, "Nobody can release a person who is here");
  peers.delete(2);
  awareness.emit("change", { added: [], updated: [], removed: [2] });
  t.mock.timers.tick(59_000);
  assert.deepEqual(live.absent(), []);
  t.mock.timers.tick(1000);
  assert.deepEqual(live.absent(), ["Editor 2"]);
  assert.equal(live.alone(), false);
  live.release();
  assert.equal(live.alone(), true);
  await tick();
  assert.equal(live.alone(), true);
  // They are back, and drawing here again.
  peers.set(2, { [field]: { blockId: "board" } });
  awareness.emit("change", { added: [2], updated: [], removed: [] });
  assert.equal(live.alone(), false);
});

test("only other editors of this board should defer a preview", (t) => {
  const { join, doc, peers, field } = fixture(t);
  const live = join();
  peers.set(2, { [field]: { blockId: "another" } });
  assert.equal(hasLivePeers(doc, "board"), false);
  peers.set(3, { [field]: { blockId: "board" } });
  assert.equal(hasLivePeers(doc, "board"), true);
  peers.get(3)[field] = null;
  assert.equal(hasLivePeers(doc, "board"), false);
  live.dispose();
});

test("losing a peer connection never authorizes competing autosaves", (t) => {
  const { join, awareness, peers, field } = fixture(t);
  const live = join();
  const update = (removed = false) => {
    awareness.emit("change", {
      added: [],
      updated: removed ? [] : [2],
      removed: removed ? [2] : [],
    });
  };
  assert(live.alone());
  peers.set(2, { [field]: { blockId: "board" } });
  update();
  assert(!live.alone());
  peers.delete(2);
  update(true);
  assert(!live.alone());
  peers.set(2, { user: { name: "Riley" } });
  update();
  assert(!live.alone());
  peers.set(2, { [field]: null });
  update();
  assert(live.alone());
});

test("after a checkpoint, undoing an image deletion resends the image", async (t) => {
  const { join, records, shapes, files, doc } = fixture(t);
  const live = join();
  const photo = { ...shape("photo"), type: "image", fileId: "img" };
  files.img = { id: "img", dataURL: "data:image/png;base64,AAAA" };
  shapes.set(photo.id, photo);
  live.flush();
  assert.deepEqual(records.get("live:image:img"), files.img);
  for (const deleted of [true, false]) {
    shapes.set(photo.id, {
      ...photo,
      isDeleted: deleted,
      version: deleted ? 2 : 3,
    });
    await live.pause();
    assert.deepEqual(records.get("live:image:img"), files.img);
    doc.transact(live.finish());
    live.saved();
    live.resume();
    await tick();
    assert.equal(records.size, 0);
  }
});

test("live reads coalesce changed keys and never clear unseen writes during a save", async (t) => {
  const { join, doc, records, received, errors, reads, notify, shapes } =
    fixture(t);
  doc.transact(() => {
    for (let n = 0; n < 1000; n++) {
      records.set(key(String(n)), shape(String(n)));
    }
  });
  const live = join();
  await tick();
  assert.equal(received[0].length, 1000);
  reads.length = 0;
  records.set(key("2"), shape("2", 2));
  records.set(key("2"), shape("2", 3));
  notify();
  notify();
  await tick();
  assert.deepEqual(reads, [key("2")]);
  assert.equal(shapes.get("2").version, 3);
  assert.equal(received.length, 2);
  await live.pause();
  records.set(key("2"), { ...shape("2", 4), isDeleted: true });
  assert.throws(() => live.finish(), /arrived during save/);
  live.resume();
  await tick();
  assert.equal(shapes.get("2").isDeleted, true);
  await live.pause();
  doc.transact(live.finish());
  assert.equal(records.size, 0);
  assert.deepEqual(errors, []);
});

test("a delayed shared image does not stall other edits or get lost during save", async (t) => {
  const { join, records, received, files, reads, errors } = fixture(t);
  const live = join();
  await tick();
  records.set(key("photo"), {
    ...shape("photo"),
    type: "image",
    fileId: "img",
  });
  records.set(key("box"), shape("box"));
  await tick();
  assert.deepEqual(received, [["box"]]);
  assert.throws(() => live.finish(), /image is still syncing/);
  reads.length = 0;
  records.set(key("box"), shape("box", 2));
  await tick();
  assert.deepEqual(reads, [key("box")]);
  const file = { id: "img", dataURL: "data:image/png;base64,AAAA" };
  records.set("live:image:img", file);
  await tick();
  assert.deepEqual(received, [["box"], ["box"], ["photo"]]);
  assert.deepEqual(files.img, file);
  assert.equal(typeof live.finish(), "function");
  assert.deepEqual(errors, []);
});

test("saving another shape never clears an image that arrived before its shape", async (t) => {
  const { join, records, doc, files } = fixture(t);
  const live = join();
  const photo = { id: "img", dataURL: "data:image/png;base64,AAAA" };
  records.set("live:image:img", photo);
  records.set(key("box"), shape("box"));
  await live.pause();
  doc.transact(live.finish());
  live.saved();
  assert.deepEqual(records.get("live:image:img"), photo);
  live.resume();
  records.set(key("photo"), {
    ...shape("photo"),
    type: "image",
    fileId: "img",
  });
  await tick();
  assert.deepEqual(files.img, photo);
  await live.pause();
  doc.transact(live.finish());
  assert.equal(records.size, 0);
});

test("a reconnect reconciles competing versions once, without echoing them", async (t) => {
  const { join, doc, records, shapes, received, errors } = fixture(t);
  const live = join();
  await live.pause();
  doc.transact(() => {
    records.set(key("box"), shape("box", 5));
    records.set("live:shape:other:box", {
      ...shape("box", 5),
      x: 42,
      versionNonce: 1,
    });
    records.set("live:shape:third:box", shape("box", 4));
  });
  assert.throws(() => live.finish(), /arrived during save/);
  live.resume();
  await tick();
  assert.deepEqual(received, [["box"]]);
  assert.equal(shapes.get("box").x, 42);
  live.flush();
  assert.equal(records.size, 3);
  await live.pause();
  doc.transact(live.finish());
  assert.equal(records.size, 0);
  assert.deepEqual(errors, []);
});

test("a rejected batch is retried and an incomplete image can be deleted", async (t) => {
  const { join, records, shapes, errors } = fixture(t);
  const live = join();
  records.set(key("bad"), { ...shape("bad"), width: null });
  records.set(key("ok"), shape("ok"));
  await tick();
  assert.equal(shapes.size, 0);
  assert.match(String(errors[0]), /Invalid drawing element/);
  assert.throws(() => live.finish(), /arrived during save/);
  records.set(key("bad"), {
    ...shape("bad", 2),
    type: "image",
    fileId: "late",
  });
  await tick();
  assert(shapes.has("ok"));
  assert.throws(() => live.finish(), /image is still syncing/);
  records.set(key("bad"), {
    ...shape("bad", 3),
    type: "image",
    fileId: "late",
    isDeleted: true,
  });
  await tick();
  assert(shapes.get("bad").isDeleted);
  assert.equal(typeof live.finish(), "function");
  assert.equal(errors.length, 1);
});

test("snapshot resets refresh restored records and respect teardown", async (t) => {
  const { join, legacy, shapes, notify, doc, received, errors } = fixture(t);
  const live = join();
  await tick();
  legacy.set(key("old"), shape("old"));
  await tick();
  assert.equal(shapes.get("old").id, "old");
  doc.canWrite = false;
  assert.throws(() => live.flush(), /no longer edit this note/);
  live.dispose();
  legacy.set(key("later"), shape("later"));
  notify();
  await tick();
  assert.deepEqual(received, [["old"]]);
  assert.deepEqual(errors, []);
});

test("presence is board-scoped, deduplicated and removed on teardown", async (t) => {
  const {
    join,
    peers,
    field,
    awareness,
    self,
    presence,
    labels,
    events,
    shapes,
    records,
    received,
    reads,
  } = fixture(t);
  const live = join();
  assert.deepEqual(labels, ["Live"]);
  shapes.set("new", shape("new"));
  live.flush();
  assert.equal([...records.values()][0].id, "new");
  const cursor = { blockId: "board", pointer: { x: 5, y: 7 } };
  peers.set(2, { [field]: cursor, user: { name: "Riley" } });
  peers.set(3, { [field]: { blockId: "other" } });
  const change = () =>
    awareness.emit("change", { added: [], updated: [2, 3], removed: [] });
  change();
  change();
  assert.equal(presence.length, 2);
  assert.equal(presence[1].length, 1);
  assert.equal(presence[1][0].username, "Riley");
  cursor.pointer = { x: 6, y: 8 };
  change();
  assert.equal(presence.length, 3);
  assert.equal(labels.length, 2);
  assert.equal(self[field].blockId, "board");
  live.dispose();
  assert.equal(self[field], null);
  assert.equal(awareness.listenerCount("change"), 0);
  assert.deepEqual(events.eventNames(), []);
  reads.length = 0;
  records.set(key("after"), shape("after"));
  await tick();
  assert.deepEqual(received, []);
  assert.deepEqual(reads, []);
});
