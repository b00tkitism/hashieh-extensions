import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { build } from "esbuild";
import * as Y from "yjs";

const { outputFiles } = await build({
  stdin: {
    contents: `export * from "./live"; export * from "./canvas"; export * from "./history";`,
    resolveDir: "addons/excalidraw",
    loader: "ts",
  },
  format: "esm",
  bundle: true,
  write: false,
});
const {
  collaborate,
  saveBoard,
  boardAt,
  history,
  merge,
  prepareRevision,
  title,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);
const tick = () => new Promise((done) => setTimeout(done, 60));
const box = (id, version = 1, more = {}) => ({
  id,
  type: "rectangle",
  x: 1,
  y: 1,
  width: 10,
  height: 15,
  version,
  versionNonce: 30 + version,
  ...more,
});
const field = "ir.abnoos.excalidraw";

// Several people with their own copy of the note. Everything goes through
// real Yjs updates, which a person who is offline sends and gets later.
async function room(t, names, { follows = () => true } = {}) {
  const people = [];
  const online = new Set();
  const peers = new Map();
  const base = scene([box("base"), box("other")]);
  const send = (from, update) => {
    for (const person of online) {
      if (person !== from) {
        Y.applyUpdate(person.ydoc, update, "remote");
      }
    }
  };
  const announce = () => people.forEach((person) => person.hear?.());

  function person(name) {
    const ydoc = new Y.Doc();
    const image = ydoc.getMap("image");
    const records = ydoc.getMap("records");
    const events = new EventEmitter();
    const shapes = new Map();
    const files = {};
    let settings = "white";
    const self = {
      name,
      ydoc,
      records,
      shapes,
      files,
      labels: [],
      errors: [],
      editing: undefined,
      locked: false,
    };
    ydoc.on("update", (update, origin) => {
      if (origin !== "remote" && online.has(self)) {
        send(self, update);
      }
    });
    const doc = {
      id: "doc",
      get canWrite() {
        return !self.reader;
      },
      image: () => (image.size ? image.toJSON() : undefined),
      records: () => ({
        get: (key) => structuredClone(records.get(key)),
        set: (key, value) => records.set(key, structuredClone(value)),
        delete: (key) => records.delete(key),
        keys: () => [...records.keys()],
      }),
      transact: (run) => ydoc.transact(run),
      watchRecords(_, changed) {
        const collect = (event) =>
          changed({ keys: [...event.keysChanged], reset: false });
        records.observe(collect);
        return { dispose: () => records.unobserve(collect) };
      },
      onDidChange(changed) {
        const collect = () => changed({ changed: ["board"], removed: [] });
        image.observe(collect);
        return { dispose: () => image.unobserve(collect) };
      },
      presence: {
        join(_, changed) {
          const known = new Map();
          self.hear = () => {
            if (!peers.has(self)) {
              return;
            }
            const here = [...peers].filter(
              ([other]) =>
                other !== self && online.has(other) && online.has(self),
            );
            here.forEach(([{ name }]) => known.set(name, true));
            const update = {
              peers: here.map(([{ name }, data]) => ({ id: name, name, data })),
              disconnected: [...known.keys()]
                .filter((id) => !here.some(([other]) => other.name === id))
                .filter((id) => [...peers.keys()].some((p) => p.name === id))
                .map((id) => ({ id, name: id, since: Date.now() })),
            };
            changed(update);
          };
          peers.set(self, {});
          queueMicrotask(announce);
          const controller = new AbortController();
          self.expel = () => {
            peers.delete(self);
            announce();
            controller.abort();
          };
          return {
            get active() {
              return !controller.signal.aborted;
            },
            signal: controller.signal,
            update(data) {
              peers.set(self, follows(name) ? data : {});
              announce();
            },
            forget() {},
            dispose() {
              peers.delete(self);
              announce();
              controller.abort();
            },
          };
        },
      },
    };
    const canvas = {
      docId: "doc",
      workspaceId: "ws",
      active: true,
      contains: () => true,
      locked: () => self.locked,
      viewport: () => ({ center: [0, 0] }),
      bounds: () => [],
      storeImage: async (_, png) => {
        await self.storing?.();
        return `png-${await png.text()}`;
      },
      updateImage: (_, id, { size, ...next }) =>
        Object.entries(next).forEach(([key, value]) => image.set(key, value)),
    };
    const ctx = {
      signal: new AbortController().signal,
      workspaces: { current: { id: "ws", activeDocId: "doc" } },
    };
    // As Excalidraw does it: the higher version wins, and an element in the
    // hand of the user is left alone.
    const editor = {
      fit() {},
      isEditing: () => !!self.editing,
      isEditingElement: (id) => self.editing === id,
      settings: () => settings,
      onEditEnd: (done) => (
        events.on("end", done),
        () => events.off("end", done)
      ),
      onEdit: (done) => (
        events.on("edit", done),
        () => events.off("edit", done)
      ),
      onPointer: () => () => {},
      participants() {},
      elements: () => [...shapes.values()],
      files: () => files,
      receive(elements, images) {
        for (const next of structuredClone(elements)) {
          const mine = shapes.get(next.id);
          if (
            self.editing !== next.id &&
            !(
              mine &&
              (mine.version > next.version ||
                (mine.version === next.version &&
                  mine.versionNonce <= next.versionNonce))
            )
          ) {
            shapes.set(next.id, next);
          }
        }
        images.forEach((image) => (files[image.id] = image));
      },
    };
    self.editor = editor;
    self.doc = doc;
    self.open = () => {
      const board = boardAt(doc, "board");
      const saved = merge(doc.records(), history(doc.records()).heads);
      shapes.clear();
      saved.elements.forEach((shape) => shapes.set(shape.id, shape));
      Object.assign(files, saved.files);
      self.board = board;
      self.basis = {
        heads: history(doc.records()).heads,
        scene: JSON.stringify(saved),
        source: board.sourceId,
        name: title(board),
      };
      self.live = collaborate(
        ctx,
        doc,
        canvas,
        board,
        editor,
        () => true,
        (label) => self.labels.push(label),
        (reason) => self.errors.push(reason.message),
        self.basis.heads,
        (next, heads) => {
          self.basis = {
            heads,
            scene: JSON.stringify(next),
            source: board.sourceId,
            name: title(board),
          };
          settings = next.appState.viewBackgroundColor ?? settings;
        },
      );
    };
    self.draw = (...drawn) => {
      drawn.forEach((shape) => shapes.set(shape.id, shape));
      events.emit("edit");
    };
    self.drop = () => {
      self.editing = undefined;
      events.emit("end");
    };
    self.leave = () => {
      self.live.flush();
      self.live.dispose();
    };
    // What the dialog does for "Save board", with its repeated attempts.
    self.save = async (name = self.basis.name, attempts = 5) => {
      await self.live.pause();
      for (let attempt = 1; ; attempt++) {
        const drawing = scene(self.visible());
        const revision = await prepareRevision(drawing, self.basis);
        try {
          await saveBoard(
            ctx,
            doc,
            canvas,
            { png: new Blob([drawing + name]), width: 10, height: 10 },
            name,
            () => true,
            self.board,
            revision,
            () => self.live.finish(attempt > 2),
          );
          self.live.dispose();
          return revision;
        } catch (reason) {
          if (attempt === attempts || !self.live.take()) {
            throw reason;
          }
        }
      }
    };
    self.visible = () => [...shapes.values()].filter((s) => !s.isDeleted);
    self.sees = () =>
      self
        .visible()
        .map(({ id }) => id)
        .sort()
        .join();
    self.offline = () => {
      online.delete(self);
      announce();
    };
    self.back = () => {
      for (const other of online) {
        Y.applyUpdate(ydoc, Y.encodeStateAsUpdate(other.ydoc), "remote");
      }
      online.add(self);
      send(self, Y.encodeStateAsUpdate(ydoc));
      announce();
    };
    people.push(self);
    online.add(self);
    t.after(() => {
      self.live?.dispose();
      ydoc.destroy();
    });
    return self;
  }

  names.forEach(person);
  const [{ ydoc }] = people;
  const first = await prepareRevision(base);
  ydoc.transact(() => {
    const image = ydoc.getMap("image");
    image.set("sourceId", "png-base");
    image.set("caption", "Excalidraw: Garden");
    image.set("bounds", [0, 0, 10, 10]);
    const records = ydoc.getMap("records");
    first.write(
      { get: (key) => records.get(key), set: (key, v) => records.set(key, v) },
      "png-base",
      "Garden",
    );
  });
  people.forEach((person) => person.open());
  await tick();
  return people;
}

function scene(elements, files = {}, appState = {}) {
  return JSON.stringify({
    type: "excalidraw",
    version: 2,
    elements,
    files,
    appState,
  });
}
const calm = (...people) => {
  for (const { name, errors, labels } of people) {
    assert.deepEqual(errors, [], name);
    assert(!labels.includes("Not shared"), name);
  }
};

test("two people go on drawing after a third has saved, and each of them can save", async (t) => {
  const [anna, ben, cara] = await room(t, ["Anna", "Ben", "Cara"]);
  anna.draw(box("anna"));
  ben.draw(box("ben"));
  await tick();
  await ben.save("Ben's garden");
  anna.draw(box("anna-later"));
  await tick();
  cara.draw(box("cara"));
  await tick();
  const all = "anna,anna-later,base,ben,cara,other";
  assert.equal(anna.sees(), all);
  assert.equal(cara.sees(), all);
  assert.equal(anna.basis.name, "Ben's garden");
  await anna.save();
  await tick();
  cara.draw(box("cara-later"));
  await cara.save();
  ben.open();
  assert.equal(ben.sees(), "anna,anna-later,base,ben,cara,cara-later,other");
  assert.equal(
    [...ben.records.keys()].filter((k) => /^live/.test(k)).length,
    0,
  );
  assert.equal(history(ben.doc.records()).heads.length, 1);
  calm(anna, ben, cara);
});

test("a save that others overtake is repeated on their version", async (t) => {
  const [anna, ben] = await room(t, ["Anna", "Ben"]);
  anna.draw(box("anna"));
  ben.draw(box("ben"));
  // Both press "Save board"; the picture of Anna needs longer.
  let wait;
  anna.storing = () => (wait ??= tick().then(tick));
  await Promise.all([anna.save(), ben.save()]);
  anna.open();
  assert.equal(anna.sees(), "anna,base,ben,other");
  assert.equal(history(anna.doc.records()).heads.length, 1);
  calm(anna, ben);
});

test("somebody who draws without a pause does not hold up a save, nor lose a stroke", async (t) => {
  const [anna, ben] = await room(t, ["Anna", "Ben"]);
  let n = 0;
  ben.storing = async () => {
    anna.draw(box(`stroke-${++n}`));
    await tick();
  };
  await ben.save();
  assert.equal(n, 3);
  anna.draw(box("last"));
  await tick();
  ben.open();
  const all = "base,last,other,stroke-1,stroke-2,stroke-3";
  assert.equal(anna.sees(), all);
  assert.equal(ben.sees(), all);
  calm(anna, ben);
});

test("saves at the same moment on two disconnected devices both stay, and a third goes on", async (t) => {
  const [anna, ben, cara] = await room(t, ["Anna", "Ben", "Cara"]);
  anna.offline();
  ben.offline();
  anna.draw(box("anna"));
  ben.draw(box("ben"));
  await anna.save();
  await ben.save();
  anna.back();
  ben.back();
  await tick();
  assert.equal(history(cara.doc.records()).heads.length, 2);
  assert.equal(cara.sees(), "anna,base,ben,other");
  cara.draw(box("cara"));
  await cara.save();
  assert.equal(history(anna.doc.records()).heads.length, 1);
  anna.open();
  assert.equal(anna.sees(), "anna,base,ben,cara,other");
  calm(anna, ben, cara);
});

test("who was offline during a save keeps new strokes and loses only what the others deleted", async (t) => {
  const [anna, ben] = await room(t, ["Anna", "Ben"]);
  anna.offline();
  anna.draw(box("anna"));
  ben.draw(box("ben"), box("other", 2, { isDeleted: true }));
  await tick();
  await ben.save();
  await tick();
  // Neither Ben's strokes nor his deletion were ever seen as live records.
  anna.back();
  await tick();
  assert.equal(anna.sees(), "anna,base,ben");
  anna.draw(box("base", 2, { isDeleted: true }));
  await tick();
  ben.open();
  assert.equal(ben.sees(), "anna,ben");
  await anna.save();
  assert.equal(anna.errors.length, 0);
});

test("a shape in the hand of the user is left alone during a save and still ends up equal", async (t) => {
  const [anna, ben] = await room(t, ["Anna", "Ben"]);
  anna.editing = "base";
  ben.draw(box("base", 5, { x: 50 }), box("other", 4, { x: 40 }));
  await tick();
  await ben.save();
  await tick();
  assert.equal(anna.shapes.get("base").x, 1);
  assert.equal(anna.shapes.get("other").x, 40);
  anna.drop();
  await tick();
  assert.equal(anna.shapes.get("base").x, 50);
  // An edit that is newer than the save wins, for everybody.
  ben.open();
  anna.editing = "base";
  await ben.save();
  anna.draw(box("base", 7, { x: 70 }));
  anna.drop();
  await tick();
  ben.open();
  assert.equal(ben.shapes.get("base").x, 70);
  calm(anna, ben);
});

test("a shape that others deleted goes when it is released unchanged, and stays when it was edited", async (t) => {
  for (const edited of [false, true]) {
    const [anna, ben] = await room(t, ["Anna", "Ben"]);
    anna.editing = "other";
    ben.draw(box("other", 2, { isDeleted: true }));
    await tick();
    await ben.save();
    await tick();
    assert.equal(anna.sees(), "base,other");
    if (edited) {
      anna.draw(box("other", 2, { x: 9 }));
    }
    anna.drop();
    await tick();
    ben.open();
    const left = edited ? "base,other" : "base";
    assert.equal(anna.sees(), left);
    assert.equal(ben.sees(), left);
    calm(anna, ben);
  }
});

test("a save of the same picture is a new base, too", async (t) => {
  const [anna, ben] = await room(t, ["Anna", "Ben"]);
  await ben.save();
  await tick();
  const { sourceId } = boardAt(ben.doc, "board");
  ben.open();
  await ben.save();
  assert.equal(boardAt(ben.doc, "board").sourceId, sourceId);
  anna.draw(box("anna"));
  // The first attempt has to succeed.
  await anna.save(undefined, 1);
  calm(anna, ben);
});

test("restoring an older version of the note leaves the same drawing for everybody", async (t) => {
  const [anna, ben] = await room(t, ["Anna", "Ben"]);
  const old = [...anna.records.entries()];
  ben.draw(box("ben"), box("base", 4, { x: 4 }));
  await tick();
  await ben.save();
  await tick();
  ben.open();
  await tick();
  ben.ydoc.transact(() => {
    ben.records.clear();
    old.forEach(([key, value]) => ben.records.set(key, value));
    ben.ydoc.getMap("image").set("sourceId", "png-base");
  });
  await tick();
  await tick();
  assert.equal(anna.sees(), "base,other");
  assert.equal(anna.shapes.get("base").x, ben.shapes.get("base").x);
  const late = merge(ben.doc.records(), history(ben.doc.records()).heads);
  assert.equal(late.elements.length, 2);
  const live = [...ben.records.values()].filter(({ id }) => id === "base");
  assert.equal(live[0].x, 4);
  calm(anna, ben);
});

test("Undo after somebody else's save reaches the others", async (t) => {
  const [anna, ben, cara] = await room(t, ["Anna", "Ben", "Cara"]);
  anna.draw(box("anna"), box("base", 2, { x: 20 }));
  await tick();
  await ben.save();
  await tick();
  // Excalidraw writes an Undo as another version of each shape.
  anna.draw(box("anna", 2, { isDeleted: true }), box("base", 3, { x: 1 }));
  await tick();
  assert.equal(cara.sees(), "base,other");
  assert.equal(cara.shapes.get("base").x, 1);
  anna.draw(box("anna", 3));
  await cara.save();
  await tick();
  ben.open();
  assert.equal(ben.sees(), "anna,base,other");
  calm(anna, ben, cara);
});

test("Undo of a save on the canvas brings back its strokes for who still draws", async (t) => {
  const [anna, ben] = await room(t, ["Anna", "Ben"]);
  const undo = new Y.UndoManager([ben.ydoc.getMap("image"), ben.records], {
    trackedOrigins: new Set([null]),
    captureTimeout: 0,
  });
  ben.draw(box("ben"));
  await tick();
  await ben.save();
  anna.draw(box("anna"));
  await tick();
  undo.undo();
  await tick();
  assert.equal(boardAt(anna.doc, "board").sourceId, "png-base");
  assert.equal(anna.sees(), "anna,base,ben,other");
  anna.draw(box("later"));
  await anna.save();
  ben.open();
  assert.equal(ben.sees(), "anna,base,ben,later,other");
  calm(anna, ben);
});

test("a picture that was changed elsewhere, or a lock, is said to be not shared until it is over", async (t) => {
  const [anna, ben] = await room(t, ["Anna", "Ben"]);
  anna.locked = true;
  anna.draw(box("anna"));
  await tick();
  assert.equal(anna.labels.at(-1), "Not shared");
  assert.match(anna.errors.at(-1), /Save a copy/);
  assert.equal(ben.sees(), "base,other");
  anna.locked = false;
  ben.draw(box("ben"));
  await tick();
  await tick();
  assert.match(anna.labels.at(-1), /^Live/);
  assert.equal(ben.sees(), "anna,base,ben,other");
  ben.ydoc.getMap("image").set("sourceId", "png-from-elsewhere");
  anna.draw(box("late"));
  await tick();
  assert.equal(anna.labels.at(-1), "Not shared");
  await assert.rejects(anna.save(), /Save a copy/);
});

test("who loses the right to edit is told at once, sends nothing more, and goes on when it is back", async (t) => {
  const [anna, ben] = await room(t, ["Anna", "Ben"]);
  ben.draw(box("ben"));
  await tick();
  // As the app does it: the shared pointers end first, then the plugin hears.
  ben.reader = true;
  ben.expel();
  ben.live.recheck();
  assert.equal(ben.labels.at(-1), "Not shared");
  assert.equal(anna.labels.at(-1), "Live");
  assert.match(ben.errors.at(-1), /no longer edit this note/);
  ben.draw(box("late"));
  await tick();
  await assert.rejects(ben.save(), /no longer edit/);
  ben.live.resume();
  await tick();
  assert.equal(anna.sees(), "base,ben,other");
  assert.equal(ben.sees(), "base,ben,late,other");
  // Others still draw and save, and this person sees nothing false.
  anna.draw(box("anna"));
  await anna.save();
  await tick();
  assert.equal(ben.labels.at(-1), "Not shared");

  ben.reader = false;
  ben.live.recheck();
  await tick();
  assert.match(ben.labels.at(-1), /^Live(?! ended)/);
  anna.open();
  await tick();
  assert.equal(anna.sees(), "anna,base,ben,late,other");
  assert.match(ben.labels.at(-1), /Anna/);
  await ben.save();
  assert.equal(history(anna.doc.records()).heads.length, 1);
});

test("a save after another only stores what changed, whatever the order of the fields", async (t) => {
  const [anna, ben] = await room(t, ["Anna", "Ben"]);
  await ben.save();
  await tick();
  const reversed = Object.entries(anna.shapes.get("base")).reverse();
  anna.shapes.set("base", Object.fromEntries(reversed));
  anna.draw(box("anna"));
  const { id } = await anna.save();
  const { put, remove } = anna.records.get(`changes:${id}`);
  assert.deepEqual([put.map((shape) => shape.id), remove], [["anna"], []]);
});

test("images survive a save by somebody else, also after they were deleted", async (t) => {
  const [anna, ben] = await room(t, ["Anna", "Ben"]);
  const image = { id: "img", dataURL: "data:image/png;base64,AAAA" };
  const photo = (version, more) =>
    box("photo", version, { type: "image", fileId: "img", ...more });
  anna.files.img = image;
  anna.draw(photo(1));
  await tick();
  anna.draw(photo(2, { isDeleted: true }));
  await tick();
  await ben.save();
  await tick();
  assert(![...anna.records.keys()].some((key) => /^live/.test(key)));
  // The new picture has no trace of it, so Undo has to send it again.
  anna.draw(photo(3));
  await tick();
  assert.deepEqual(anna.records.get("live:image:img"), image);
  ben.open();
  assert.deepEqual(ben.files.img, image);
  calm(anna, ben);
});

test("people with a version that cannot follow a save are named until they leave", async (t) => {
  const [anna, ben] = await room(t, ["Anna", "Ben"], {
    follows: (name) => name !== "Ben",
  });
  assert.deepEqual(anna.live.older(), ["Ben"]);
  assert.deepEqual(ben.live.older(), []);
  // Their own save is no problem.
  await ben.save("Renamed");
  await tick();
  assert.deepEqual(anna.live.older(), []);
  assert.equal(anna.basis.name, "Renamed");
  anna.draw(box("anna"));
  await anna.save();
  calm(anna, ben);
});
