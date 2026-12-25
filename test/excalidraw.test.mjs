import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { deflateSync } from "node:zlib";
import { build } from "esbuild";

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
const { readScene } = await load("scene");
const { boardAt, listBoards, saveBoard, repairBoard, place } =
  await load("canvas");
const { message } = await load("recovery");
const rectangle = {
  id: "shape",
  type: "rectangle",
  x: 1,
  y: 1,
  width: 8,
  height: 6,
};
const scene = { type: "excalidraw", elements: [rectangle], files: {} };
const json = (object) => new Blob([JSON.stringify(object)]);

function packed(text, compressed = true) {
  const bytes = compressed ? deflateSync(text) : Buffer.from(text);
  const meta = {
    encoding: "bstring",
    compressed,
    encoded: bytes.toString("latin1"),
  };
  const data = Buffer.from(
    "application/vnd.excalidraw+json\0" + JSON.stringify(meta),
    "latin1",
  );
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  // Only metadata is read; no image decoder or canvas allocation is required.
  return new Blob([
    Buffer.from("89504e470d0a1a0a", "hex"),
    size,
    "tEXt",
    data,
    Buffer.alloc(4),
  ]);
}

test("whiteboard messages show no class name for the host's or the addon's errors", () => {
  class PluginError extends Error {
    name = "PluginError";
  }
  assert.equal(message(new PluginError("Closed workspace")), "Closed workspace");
  assert.equal(message(Error("No active document")), "No active document");
  assert.equal(
    message(Error("PluginError: quoted")),
    "PluginError: quoted",
    "only the class name is removed",
  );
  // canvas.open() rejects with this. A browser error can have no text.
  assert.equal(
    message(new DOMException("Canvas unavailable", "TimeoutError")),
    "Canvas unavailable",
  );
  assert.equal(message(new DOMException("", "AbortError")), "AbortError");
  assert.equal(message(undefined), "undefined");
  const foreign = runInNewContext(`new TypeError("Editor failed")`);
  assert.equal(message(foreign), "Editor failed", "an error of another frame");
  assert.equal(message("Plain text"), "Plain text");
});

test("a double click makes one note, and one that nobody sees goes to the trash", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = () => new Promise(setImmediate);
  const { noteMaker } = await load("new-note");
  const ws = { id: "w" };
  const listeners = new Set();
  const calls = [];
  let shown;
  const ctx = {
    signal: new AbortController().signal,
    workspaces: { current: ws },
    canvas: {
      onDidChange(run) {
        listeners.add(run);
        return { dispose: () => listeners.delete(run) };
      },
    },
    docs: {
      create: async () => `note${calls.push("create")}`,
      open: (_, id) => calls.push(`open ${id}`),
      trash: async (_, id) => void calls.push(`trash ${id}`),
      current: async () => shown && { id: shown },
    },
  };
  const newNote = noteMaker(ctx, () => calls.push("draw"));
  const first = newNote();
  await newNote();
  await settle();
  listeners.forEach((run) => run({ docId: "other" }));
  listeners.forEach((run) => run({ docId: "note1" }));
  await first;
  assert.deepEqual(calls.splice(0), ["create", "open note1", "draw"]);
  assert.equal(listeners.size, 0);

  // The user goes to another note, or stays with a slow one.
  for (const stays of [false, true]) {
    shown = stays ? "note1" : "other";
    const waiting = newNote();
    await settle();
    t.mock.timers.tick(15_000);
    await waiting;
    const rest = stays ? [] : ["trash note1"];
    assert.deepEqual(calls.splice(0), ["create", "open note1", ...rest]);
  }
});

test("Excalidraw imports JSON and compressed and uncompressed PNG scenes losslessly", async () => {
  const drawing = { ...scene, name: "نقشه 🗺️" };
  const text = JSON.stringify(drawing);
  for (const file of [json(drawing), packed(text), packed(text, false)]) {
    assert.equal(await readScene(file), text);
  }
});

test("rejects empty, flattened, truncated, oversized and over-expanded drawings", async () => {
  const size = 24 * 1024 * 1024;
  await assert.rejects(readScene(new Blob([])), /24 MiB/);
  await assert.rejects(
    readScene(new Blob([new Uint8Array(size + 1)])),
    /24 MiB/,
  );
  await assert.rejects(readScene(packed(" ".repeat(size + 1))), /uncompressed/);
  await assert.rejects(readScene(packed("{}").slice(0, -1)), /no embedded/);
  await assert.rejects(readScene(packed("{}").slice(0, 8)), /no embedded/);
  await assert.rejects(
    readScene(json({ ...scene, elements: Array(20001).fill(rectangle) })),
    /20,000/,
  );
});

test("valid scenes above the former byte and shape limits remain editable", async () => {
  const file = json({
    ...scene,
    elements: Array.from({ length: 12000 }, (_, i) => ({
      ...rectangle,
      id: `text-${i}`,
      type: "text",
      text: "a".repeat(1024),
    })),
  });
  assert.ok(file.size > 12 * 1024 * 1024);
  assert.equal(JSON.parse(await readScene(file)).elements.length, 12000);
});

test("rejects malformed or unavailable content before opening the editor", async () => {
  const image = { ...rectangle, type: "image", fileId: "a" };
  for (const data of [
    { type: "other", elements: [] },
    { ...scene, elements: [null] },
    { ...scene, elements: [{ ...rectangle, x: "12" }] },
    { ...scene, elements: [{ ...rectangle, type: "unknown" }] },
    { ...scene, elements: [{ ...rectangle, type: "iframe" }] },
    { ...scene, elements: [image] },
    {
      ...scene,
      elements: [image],
      files: { a: { dataURL: "https://example.test/a.png" } },
    },
    { ...scene, files: "file" },
  ]) {
    await assert.rejects(
      readScene(json(data)),
      undefined,
      JSON.stringify(data),
    );
  }
});

function fixture(id = "doc") {
  const blocks = new Map();
  const metadata = new Map();
  const surface = { id: "surface", children: [] };
  const workspace = { id: "ws" };
  const ctx = {
    signal: new AbortController().signal,
    workspaces: { current: { id: workspace.id, activeDocId: id } },
    storage: { blobs: { put: () => assert.fail("legacy host blob writer") } },
  };
  let writing = false;
  const doc = {
    id,
    canWrite: true,
    block: (key) => blocks.get(key),
    image(key) {
      const block = blocks.get(key);
      if (block?.flavour !== "affine:image") {
        return;
      }
      const { sourceId, caption, xywh } = block.props;
      try {
        return { sourceId, caption, bounds: JSON.parse(xywh) };
      } catch {
        return;
      }
    },
    records: (key) => metadata.get(key),
    transact(fn) {
      writing = true;
      try {
        fn();
      } finally {
        writing = false;
      }
    },
  };
  const store = {
    workspace,
    blobSync: { set: async (blob) => blob.text() },
    id,
    readonly: false,
    getParent: () => surface,
    addBlock(flavour, props, parent) {
      assert(writing);
      assert.equal(parent, surface.id);
      const key = `block-${blocks.size}`;
      const block = { flavour, props, id: key };
      surface.children.push(block);
      blocks.set(key, block);
      metadata.set(key, new Map());
      return key;
    },
    updateBlock(key, props) {
      assert(writing);
      Object.assign(blocks.get(key).props, props);
    },
  };
  const gfx = {
    surface,
    doc: store,
    viewport: { center: { x: 200, y: 200 } },
    layer: { generateIndex: () => `z${blocks.size}` },
    get gfxElements() {
      return surface.children.map(({ props }) => {
        const [x, y, w, h] = JSON.parse(props.xywh);
        return { elementBound: { x, y, w, h } };
      });
    },
    getElementById: () => ({ isLocked: () => false }),
  };
  const properties = ({ bounds, ...props }) => ({
    ...props,
    xywh: JSON.stringify(bounds),
    width: bounds[2],
    height: bounds[3],
  });
  const canvas = {
    docId: id,
    workspaceId: workspace.id,
    get active() {
      return (
        this.root.isConnected &&
        this.host.store === store &&
        gfx.surface === surface
      );
    },
    get readonly() {
      return store.readonly;
    },
    contains: (key) => store.getParent(key) === surface,
    locked: (key) => gfx.getElementById(key).isLocked(),
    viewport: () => ({ center: [200, 200] }),
    blocks: (flavour) =>
      surface.children
        .filter((block) => block.flavour === flavour)
        .map((block) => block.id),
    bounds: () => gfx.gfxElements.map((element) => element.elementBound),
    storeImage: (_, blob) => store.blobSync.set(blob),
    insertImage: (_, image) =>
      store.addBlock(
        "affine:image",
        {
          ...properties(image),
          index: gfx.layer.generateIndex(),
        },
        surface.id,
      ),
    updateImage: (_, key, image) => store.updateBlock(key, properties(image)),
    replaceImageSource: (_, key, sourceId) =>
      store.updateBlock(key, { sourceId }),
    gfx,
    store,
    host: { store, isConnected: true },
    root: { isConnected: true },
  };
  const save = (source, original, alive = () => true) =>
    saveBoard(
      ctx,
      doc,
      canvas,
      { png: new Blob([source]), width: 300, height: 150 },
      "Map",
      alive,
      original,
    );
  const list = () => listBoards(doc, canvas);
  return { ctx, store, canvas, doc, list, save, blocks, surface };
}
test("same names and block IDs on different documents are independent; saves preserve native geometry", async () => {
  const a = fixture("a");
  const b = fixture("b");
  const initial = await a.save("first");
  await a.save("second");
  await b.save("third");
  const [first, second] = a.list();
  assert.deepEqual(initial, first);
  const [third] = b.list();
  assert.equal(first.id, third.id);
  assert.equal(first.caption, third.caption);
  assert(first.bounds[0] + first.bounds[2] < second.bounds[0]);
  const native = a.doc.block(first.id).props;
  Object.assign(native, { xywh: "[7,8,90,45]", rotate: 20 });
  await a.save("edited", first);
  assert.deepEqual(a.list(), [
    { ...first, bounds: [7, 8, 90, 45], sourceId: "edited" },
    second,
  ]);
  assert.equal(native.rotate, 20);
  assert.equal(native.index, "z0");
  assert.deepEqual(b.list(), [third]);
  native.caption = "Renamed in AFFiNE";
  assert.equal(boardAt(a.doc, first.id).caption, native.caption);
  native.sourceId = "ordinary-photo";
  assert.deepEqual(a.list(), [second]);
  native.caption = first.caption;
  native.xywh = "broken";
  assert.deepEqual(a.list(), [second]);
});

test("placement avoids overlapping native bounds even when out of order", () => {
  const [x] = place([0, 0], 2, [
    { x: 400, y: 0, w: 50, h: 100 },
    { x: -150, y: -50, w: 400, h: 100 },
  ]);
  assert(x >= 450);
  assert.throws(() => place([0, 0], Infinity, []), /area/);
});

test("read-only and locked boards reject writes before storing a blob", async () => {
  const f = fixture();
  await f.save("first");
  let puts = 0;
  f.store.blobSync.set = async () => {
    puts++;
    return "next";
  };
  f.doc.canWrite = false;
  await assert.rejects(f.save("next"), /no longer edit/);
  f.doc.canWrite = true;
  f.canvas.gfx.getElementById = () => ({ isLocked: () => true });
  await assert.rejects(f.save("next", f.list()[0]), /locked/);
  assert.equal(puts, 0);
});

test("a stale save cannot overwrite a peer, a closed canvas or another document", async () => {
  for (const change of [
    (f) => {
      f.doc.canWrite = false;
    },
    (f) => {
      f.store.readonly = true;
    },
    (f) => {
      f.canvas.root.isConnected = false;
    },
    (f) => {
      f.canvas.gfx.surface = { ...f.surface };
    },
    (f) => {
      f.canvas.host.store = { ...f.store };
    },
    (f) => {
      f.ctx.workspaces.current.id = "elsewhere";
    },
    (f) => {
      f.ctx.workspaces.current.activeDocId = "elsewhere";
    },
    (f) => {
      f.store.getParent = () => undefined;
    },
    (f) => {
      f.doc.block("block-0").props.sourceId = "peer";
    },
    (f) => {
      f.doc.block("block-0").props.caption = "peer";
    },
    (f) => {
      f.blocks.clear();
    },
    (f) => {
      f.ctx.signal = AbortSignal.abort();
    },
    (f) => {
      f.closed = true;
    },
  ]) {
    const f = fixture();
    await f.save("first");
    const [original] = f.list();
    f.store.blobSync.set = async () => {
      change(f);
      return "next";
    };
    await assert.rejects(
      f.save("next", original, () => !f.closed),
      /no longer edit|changed/,
    );
    assert.notEqual(f.doc.block(original.id)?.props.sourceId, "next");
  }
});

async function legacyBoard() {
  const f = fixture();
  const png = packed(JSON.stringify(scene));
  const bytes = Buffer.from(await png.arrayBuffer());
  const old = createHash("sha256").update(bytes).digest("hex");
  const key = createHash("sha256")
    .update(bytes)
    .digest("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_");
  await f.save(old);
  const [board] = f.list();
  f.ctx.storage.blobs.get = async (id) => {
    assert.equal(id, old);
    return png;
  };
  f.store.blobSync.set = async (blob) => {
    assert.deepEqual(Buffer.from(await blob.arrayBuffer()), bytes);
    return key;
  };
  const repair = () =>
    repairBoard(f.ctx, f.doc, f.canvas, board, () => !f.closed);
  return Object.assign(f, { board, key, repair });
}

test("repair reuses the original PNG and only changes the native source and marker", async () => {
  const f = await legacyBoard();
  const props = f.doc.block(f.board.id).props;
  props.rotate = 32;
  props.xywh = "[9,8,765,432]";
  const expected = { ...props, sourceId: f.key };
  await f.repair();
  assert.deepEqual(props, expected);
  assert.equal(f.doc.records(f.board.id).get("source"), f.key);
  assert.equal(f.list().length, 1);
  await assert.rejects(f.repair(), /changed/);
});

test("repair keeps the original when bytes are missing, malformed or from another drawing", async () => {
  for (const bad of [
    undefined,
    json(scene),
    packed("{}"),
    packed(JSON.stringify({ ...scene, name: "Other" })),
  ]) {
    const f = await legacyBoard();
    f.ctx.storage.blobs.get = async () => bad;
    f.store.blobSync.set = () => assert.fail("must not write");
    await assert.rejects(f.repair(), /original|device|scene|match/i);
    assert.deepEqual(f.list(), [f.board]);
  }
});

test("repair rechecks the document, lock and original after reading and after writing", async () => {
  for (const afterRead of [true, false]) {
    for (const change of [
      (f) => {
        f.closed = true;
      },
      (f) => {
        f.doc.canWrite = false;
      },
      (f) => {
        f.canvas.gfx.getElementById = () => ({ isLocked: () => true });
      },
      (f) => {
        f.doc.block(f.board.id).props.sourceId = "peer";
      },
    ]) {
      const f = await legacyBoard();
      if (afterRead) {
        const get = f.ctx.storage.blobs.get;
        f.ctx.storage.blobs.get = async (id) => {
          change(f);
          return get(id);
        };
        f.store.blobSync.set = () => assert.fail("must not write");
      } else {
        f.store.blobSync.set = async () => {
          change(f);
          return f.key;
        };
      }
      await assert.rejects(f.repair(), /no longer edit|changed/);
      assert.notEqual(f.list()[0].sourceId, f.key);
      assert.equal(f.doc.records(f.board.id).get("source"), f.board.sourceId);
    }
  }
});
