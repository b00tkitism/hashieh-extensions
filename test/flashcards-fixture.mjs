import { build } from "esbuild";
import * as Y from "yjs";

const { outputFiles } = await build({
  stdin: {
    contents: ["halves", "schedules", "content", "lines"]
      .map((name) => `export * from "./plugins/flashcards/${name}";`)
      .join("\n"),
    resolveDir: ".",
  },
  bundle: true,
  format: "esm",
  write: false,
});
export const cards = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);

export const text = "Paris is the capital of France.";
export const settle = () => new Promise(setImmediate);

function storageOf(doc, map) {
  const entries = doc.getMap(map);
  return {
    canWrite: true,
    get: (name) => entries.get(name),
    set: (name, value) => void entries.set(name, structuredClone(value)),
    delete: (name) => entries.delete(name),
    entries: () => structuredClone(entries.toJSON()),
    onDidChange(fn) {
      const listener = ({ keysChanged }) => fn([...keysChanged]);
      entries.observe(listener);
      return { dispose: () => entries.unobserve(listener) };
    },
    whenSynced: async () => {},
  };
}

/** A note with lines, records and Undo, as the app has them. */
export function openNote(id, state = new Y.Doc()) {
  const lines = state.getMap("lines");
  const undo = new Y.UndoManager(lines, {
    trackedOrigins: new Set([id]),
    captureTimeout: 0,
  });
  const inScope = new Set();
  state.on("beforeObserverCalls", () => {
    for (const name of state.share.keys()) {
      if (name.startsWith("ext:") && !inScope.has(name)) {
        inScope.add(name);
        undo.addToScope(state.getMap(name));
      }
    }
  });
  const listeners = { change: new Set(), writable: new Set() };
  const listen = (kind) => (fn) => {
    listeners[kind].add(fn);
    return { dispose: () => listeners[kind].delete(fn) };
  };
  let transfers;
  const change = (fn, made, origin = id) => {
    transfers = made;
    state.transact(fn, origin);
  };
  /** Of the plugin. Without a step it is in no history, as in the app. */
  const transact = (fn, { undo = "step" } = {}) =>
    change(fn, undefined, undo === "none" ? "quiet" : id);
  const records = (line) => state.getMap(`ext:${line}`);
  state.on("afterTransaction", ({ origin, changedParentTypes }) => {
    const changed = new Set();
    for (const [type, events] of changedParentTypes) {
      const [name] = [...state.share].find(([, root]) => root === type) ?? [];
      if (name === "lines") {
        events.forEach(({ keysChanged }) =>
          keysChanged.forEach((key) => changed.add(key)),
        );
      } else if (name) {
        changed.add(name.slice(4));
      }
    }
    if (!changed.size) {
      return;
    }
    const event = {
      added: [],
      changed: [...changed].filter((line) => lines.has(line)),
      removed: [...changed].filter((line) => !lines.has(line)),
      source:
        origin === undo
          ? undo.undoing
            ? "undo"
            : "redo"
          : origin === id
            ? "user"
            : origin === "quiet"
              ? "plugin"
              : "remote",
      transfers,
    };
    transfers = undefined;
    listeners.change.forEach((fn) => fn(event));
  });
  const blockOf = (line) =>
    lines.has(line)
      ? { id: line, text: lines.get(line), children: [] }
      : undefined;
  const doc = {
    id,
    ready: true,
    canWrite: true,
    blocks: () => [...lines.keys()].map(blockOf),
    block: blockOf,
    records: (line) => storageOf(state, `ext:${line}`),
    transact,
    whenSynced: async () => {},
    onDidChange: listen("change"),
    onDidChangeWritable: listen("writable"),
  };
  const take = (line) => ({
    from: line,
    fromDoc: id,
    text: lines.get(line),
    records: records(line).toJSON(),
  });
  const put = (line, { text, records: saved }) => {
    lines.set(line, text);
    // Those of an empty line make room.
    if (Object.keys(saved).length) {
      records(line).clear();
    }
    Object.entries(saved).forEach(([name, value]) =>
      records(line).set(name, value),
    );
  };
  const drop = (line) => {
    lines.delete(line);
    records(line).clear();
  };
  return {
    state,
    doc,
    undo: () => undo.undo(),
    redo: () => undo.redo(),
    write: (line, value) => change(() => lines.set(line, value)),
    remove: (line) => change(() => drop(line)),
    /** "- " in front of a line, or "Turn into". */
    convert(from, to) {
      const taken = take(from);
      const made = [{ from, to, reason: "convert" }];
      change(() => {
        put(to, taken);
        drop(from);
      }, made);
    },
    cut(line) {
      const taken = take(line);
      change(() => drop(line));
      return taken;
    },
    copy: take,
    /** Only the text. The empty line and its records stay. */
    cutText(line) {
      const taken = take(line);
      change(() => lines.set(line, ""));
      return taken;
    },
    paste(to, taken) {
      const { from, fromDoc } = taken;
      const origin = fromDoc === id ? { from } : { from, fromDoc };
      change(() => put(to, taken), [{ ...origin, to, reason: "paste" }]);
    },
    version: () => [...lines.keys()].map((line) => [line, take(line)]),
    /** Page history: other lines and records, and no Undo step. */
    restore(version) {
      state.transact(() => {
        [...lines.keys()].forEach(drop);
        version.forEach(([line, taken]) => put(line, taken));
      }, "history");
    },
    allow(canWrite) {
      doc.canWrite = canWrite;
      listeners.writable.forEach((fn) => fn(canWrite));
    },
  };
}

/** One person's device. `parts` has what an earlier start left there. */
export function device(ids = ["note"], parts = {}) {
  const root = parts.root ?? new Y.Doc();
  const own = parts.own ?? new Y.Doc();
  const local = parts.local ?? new Y.Doc();
  const notes = Object.fromEntries(
    ids.map((id) => [id, openNote(id, parts.notes?.[id].state)]),
  );
  const listed = new Set(ids);
  const notices = [];
  const errors = [];
  const reads = [];
  const ctx = {
    env: { supports: () => true },
    storage: {
      workspace: storageOf(root, "shared"),
      user: storageOf(own, "own"),
      device: storageOf(local, "device"),
    },
    ui: { notify: (message) => notices.push(message) },
    log: {
      error: (error) => errors.push(error),
      warn: (_, error) => errors.push(error),
    },
    docs: {
      list: () => [...listed],
      get: async (_, id) => notes[id].doc,
      versions: async () =>
        Object.fromEntries(
          [...listed].map((id) => [
            id,
            Buffer.from(Y.encodeStateVector(notes[id].state)).toString("hex") +
              JSON.stringify(notes[id].version()).length,
          ]),
        ),
      async readBlocks(_, id, wanted) {
        reads.push(id);
        const { doc } = notes[id];
        return doc.missing
          ? undefined
          : doc
              .blocks()
              .filter((line) => wanted.includes(line.id))
              .map((line) => ({
                ...line,
                records: doc.records(line.id).entries(),
              }));
      },
    },
  };
  const ws = { id: "w" };
  const moves = new Map();
  const watching = new Map();
  const stateOf = (card) =>
    notes[card.doc].doc.ready
      ? cards.stateIn(notes[card.doc].doc, card.block)
      : undefined;
  const me = {
    root,
    own,
    local,
    notes,
    ctx,
    ws,
    notices,
    errors,
    reads,
    listed,
    follow(id = "note") {
      const watch = cards.keepWhole(ctx, ws, notes[id].doc, moves);
      watching.set(id, watch);
    },
    leave() {
      watching.forEach((watch) => watch.dispose());
      watching.clear();
    },
    /** The same device after a reload: only what was saved is left. */
    reload() {
      me.leave();
      return device(ids, me);
    },
    make: (question, line = "line", id = "note") =>
      cards.savePair(
        ctx,
        ws,
        notes[id].doc,
        () =>
          cards.createCard(
            ctx,
            `${id}:${line}`,
            { doc: id, block: line, state: { due: new Date(0), reps: 0 } },
            (created) =>
              notes[id].doc.transact(() =>
                cards.writeQuestion(notes[id].doc, line, question, { created }),
              ),
          ),
        "Card saved",
      ),
    review(key = "note:line", reps = 7) {
      const card = cards.openDeck(ctx)[key];
      cards.saveReview(ctx, key, card, { ...card.state, reps });
    },
    removeCard(line = "line", id = "note") {
      const { doc } = notes[id];
      cards.removeCard(ctx, `${id}:${line}`, () =>
        doc.transact(() => cards.clearQuestion(doc.records(line))),
      );
    },
    card: (key = "note:line") => cards.openDeck(ctx)[key],
    sorted: (docId) =>
      cards.sortOut(cards.openDeck(ctx), listed, stateOf, docId),
    /** Line, question and reviews of each card that is shown. */
    shown: () =>
      me
        .sorted()
        .cards.map(([key, { doc, block, state }]) => [
          key,
          cards.readQuestion(notes[doc].doc.records(block)).question,
          state.reps,
        ]),
  };
  return me;
}

const send = (from, to) => Y.applyUpdate(to, Y.encodeStateAsUpdate(from));
export const sendNote = (from, to, id = "note") =>
  send(from.notes[id].state, to.notes[id].state);
export const sendRoot = (from, to) => send(from.root, to.root);
export function meet(...devices) {
  for (const from of devices) {
    for (const to of devices) {
      if (from !== to) {
        Object.keys(from.notes).forEach((id) => sendNote(from, to, id));
        sendRoot(from, to);
      }
    }
  }
}
