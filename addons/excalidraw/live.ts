import type { DocHandle, PluginContext, PresenceUpdate } from "@hashieh-ext/api";
import { boardAt, checkWrite, type Board, type Canvas } from "./canvas";
import { history, merge, type Saved } from "./history";
import {
  maxBytes,
  maxElements,
  validateScene,
  type BoardEditor,
  type LiveElement,
  type LiveFile,
  type Participant,
  type Pointer,
} from "./scene";

// Long enough for a reload or a short loss of the network.
const patience = 60_000;
const stamp = (shape: LiveElement) => `${shape.version}:${shape.versionNonce}`;
/** The label of a board whose strokes do not reach the others. */
export const notShared = "Not shared";

export function hasLiveChanges(doc: DocHandle, id: string) {
  const records = doc.records(id);
  return records.keys().some((key) => key.startsWith("live:shape:"));
}

// While collaborating, persist the individual records and let the last
// editor refresh the PNG. Only "Save board" replaces it earlier, and every
// open editor then goes on from there. Never publish presence just to read
// a drawing.
export function hasLivePeers(doc: DocHandle, id: string) {
  return doc.presence.peers(id).length > 0;
}

// Awareness carries only presence. All drawing edits go through the document
// transaction so the normal write checks, offline queue and sync ACL apply.
function presence(
  doc: DocHandle,
  board: Board,
  editor: BoardEditor,
  active: () => boolean,
  report: (message: string) => void,
  error: (reason: unknown) => void,
) {
  // A dropped connection removes awareness entries on both devices. Only
  // an explicit Leave or a switch to another board releases a known peer.
  // Otherwise two disconnected editors could each replace their shared base.
  let alone = false;
  let absent: PresenceUpdate["disconnected"] = [];
  // Before 1.7.2 an open editor could not go on once somebody else had saved.
  const older = new Map<string, string>();
  let lastPeers = "";
  let lastLabel = "";
  let closed = false;
  const publish = (pointer?: Pointer) => {
    if (closed || !active()) {
      return;
    }
    try {
      session.update({ ...pointer, follows: true });
    } catch (reason) {
      closed = true;
      alone = false;
      error(reason);
    }
  };
  const update = (event: PresenceUpdate) => {
    if (closed || !active()) {
      return;
    }
    alone = !event.peers.length && !event.disconnected.length;
    absent = event.peers.length ? [] : event.disconnected;
    const peers: Participant[] = [];
    const known = [...event.peers, ...event.disconnected].map(({ id }) => id);
    for (const id of older.keys()) {
      if (!known.includes(id)) {
        older.delete(id);
      }
    }
    for (const { id, name, data } of event.peers) {
      if (data.follows === true) {
        older.delete(id);
      } else {
        older.set(id, name);
      }
      const person: Participant = { id, username: name };
      const point = data.pointer;
      if (
        point &&
        typeof point === "object" &&
        !Array.isArray(point) &&
        typeof point.x === "number" &&
        Number.isFinite(point.x) &&
        typeof point.y === "number" &&
        Number.isFinite(point.y)
      ) {
        person.pointer = {
          x: point.x,
          y: point.y,
          tool: point.tool === "laser" ? "laser" : "pointer",
        };
        person.button = data.button === "down" ? "down" : "up";
      }
      peers.push(person);
    }
    const interrupted = !peers.length && !alone;
    const signature = JSON.stringify([interrupted, peers]);
    if (signature === lastPeers) {
      return;
    }
    lastPeers = signature;
    editor.participants(peers);
    const label = peers.length
      ? `Live · ${peers.map((p) => p.username).join(", ")}`
      : interrupted
        ? "Live · waiting to reconnect"
        : "Live";
    if (label !== lastLabel) {
      lastLabel = label;
      report(label);
    }
  };
  const session = doc.presence.join(board.id, update);
  publish();
  const unsubscribe = editor.onPointer(publish);
  session.signal.addEventListener("abort", () => {
    if (!closed) {
      closed = true;
      editor.participants([]);
      report("Live ended");
    }
  });
  return {
    ended: () => closed || !session.active,
    alone: () => alone && !closed && session.active,
    /** Who has this board open in a version that cannot follow a save. */
    older: () =>
      absent.length &&
      absent.every(({ since }) => Date.now() - since >= patience)
        ? []
        : [...older.values()],
    /** Everyone this waits for, if all of them have been gone for long. */
    absent: () =>
      absent.every(({ since }) => Date.now() - since >= patience)
        ? absent.map(({ name }) => name)
        : [],
    /** Do not wait for them. Only the user can decide that. */
    release() {
      absent.forEach(({ id }) => session.forget(id));
      alone ||= absent.length > 0;
      absent = [];
    },
    disconnect() {
      closed = true;
      unsubscribe();
      session.dispose();
    },
  };
}

export function collaborate(
  ctx: PluginContext,
  doc: DocHandle,
  canvas: Canvas,
  board: Board,
  editor: BoardEditor,
  alive: () => boolean,
  report: (message: string) => void,
  error: (reason: unknown) => void,
  /** The revisions that the drawing in the editor was opened from. */
  heads = history(doc.records(board.id)).heads,
  /** Somebody else saved the board, and this editor goes on from there. */
  followed: (saved: Saved, heads: string[]) => void = () => {},
) {
  const shared = sharedDrawing(doc, board.id, editor);
  const { records, session, sent, knownFiles, observed, waiting, deferred } =
    shared;
  // The initial scene is already shared; opening it must never echo it.
  for (const shape of editor.elements()) {
    sent.set(shape.id, stamp(shape));
  }
  let stale = true;
  // Everybody who saves adds a revision in the same transaction as the new
  // picture. A picture without one was not saved by an editor of this board.
  function follow() {
    const current = boardAt(doc, board.id);
    if (!current) {
      return false;
    }
    const { heads: next, revisions } = history(records);
    if (
      (current.sourceId === board.sourceId &&
        current.caption === board.caption &&
        next.join() === heads.join()) ||
      !next.some((id) => revisions.get(id)?.source === current.sourceId)
    ) {
      return false;
    }
    let saved: Saved;
    try {
      saved = merge(records, next);
    } catch (reason) {
      // Without a readable base, this is a conflict like any other.
      console.warn(reason);
      return false;
    }
    shared.rebase(saved);
    heads = next;
    Object.assign(board, current);
    followed(saved, heads);
    return true;
  }
  /** Throws if this board cannot be written. */
  function check() {
    const current = boardAt(doc, board.id);
    const replaced =
      current?.sourceId !== board.sourceId || current.caption !== board.caption;
    const changed = (stale || replaced) && follow();
    stale = false;
    checkWrite(ctx, doc, canvas, alive, board);
    return changed;
  }
  check();
  // Load pending strokes before enabling input or announcing presence.
  shared.read();
  if (observed.size) {
    editor.fit();
  }
  for (const shape of editor.elements()) {
    sent.set(shape.id, stamp(shape));
  }
  let writing = false;
  let paused = false;
  let label = "";
  let sharing = true;
  // Never claim "Live" while the strokes of this person stay here.
  function setSharing(value: boolean) {
    if (sharing !== value) {
      sharing = value;
      report(value ? label : notShared);
    }
  }
  let disposed = false;
  const pending = new Set<string>();
  let reading: Promise<void> | undefined;
  let rescan = false;
  let lastWrite = -Infinity;
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  const active = () => !disposed && alive();
  function flush(duringEdit = false) {
    clearTimeout(flushTimer);
    flushTimer = undefined;
    if (!active()) {
      return;
    }
    try {
      send(duringEdit);
    } catch (reason) {
      setSharing(false);
      throw reason;
    }
    setSharing(true);
  }
  function send(duringEdit: boolean) {
    check();
    const changes: LiveElement[] = [];
    let count = 0;
    for (const shape of editor.elements()) {
      if (!shape.isDeleted) {
        count++;
      }
      const previous = sent.get(shape.id);
      if (previous === stamp(shape)) {
        continue;
      }
      // Excalidraw creates a zero-sized element on pointer down. Sending
      // that placeholder would delay the first visible point by a full batch.
      if (
        duringEdit &&
        previous === undefined &&
        !shape.isDeleted &&
        shape.width === 0 &&
        shape.height === 0 &&
        editor.isEditing()
      ) {
        continue;
      }
      changes.push(shape);
    }
    if (!changes.length) {
      return;
    }
    const files = new Map<string, LiveFile>();
    for (const shape of changes) {
      if (!shape.isDeleted && shape.fileId && !knownFiles.has(shape.fileId)) {
        const file = editor.files()[shape.fileId];
        if (!file) {
          throw Error("Image is still loading. Retry after it appears.");
        }
        files.set(shape.fileId, file);
      }
    }
    if (
      count > maxElements ||
      new Blob([JSON.stringify([changes, ...files.values()])]).size > maxBytes
    ) {
      throw Error(
        "These live changes exceed the drawing limit. Export before leaving.",
      );
    }
    writing = true;
    try {
      // The drawing has its own Undo. These batches would push the user's
      // steps out of the note's history.
      doc.transact(
        () => {
          for (const [key, file] of files) {
            records.set(`live:image:${key}`, file);
          }
          for (const shape of changes) {
            // Separate writers keep their versions until the preview is saved.
            records.set(`live:shape:${session}:${shape.id}`, shape);
          }
        },
        { undo: "none" },
      );
      for (const key of files.keys()) {
        knownFiles.add(key);
      }
      for (const shape of changes) {
        sent.set(shape.id, stamp(shape));
        observed.set(`live:shape:${session}:${shape.id}`, stamp(shape));
      }
      lastWrite = performance.now();
    } finally {
      writing = false;
    }
  }
  function schedule() {
    if (!paused && !disposed && !flushTimer) {
      // Send the first visible change promptly, then coalesce drag events.
      const delay = Math.max(0, 45 - (performance.now() - lastWrite));
      flushTimer = setTimeout(() => {
        try {
          flush(true);
        } catch (reason) {
          error(reason);
        }
      }, delay);
    }
  }
  function receive() {
    reading = undefined;
    if (!active() || paused) {
      return;
    }
    take();
    if (!sharing) {
      schedule();
    }
  }
  /** Applies what the others have saved or drawn. True if there was any. */
  function take() {
    const all = check() || rescan;
    const dirty = all ? undefined : [...pending];
    pending.clear();
    rescan = false;
    const read = shared.read(dirty);
    if (all) {
      // What nobody has saved or received yet belongs to the new base, too.
      schedule();
    }
    return all || read;
  }
  const queue = () => {
    if (!paused && !disposed && !writing) {
      reading ??= Promise.resolve()
        .then(receive)
        .catch((reason) => {
          // A rejected batch must never be treated as already applied.
          rescan = true;
          error(reason);
        });
    }
  };
  const join = () =>
    presence(
      doc,
      board,
      editor,
      active,
      (text) => {
        label = text;
        if (sharing) {
          report(text);
        }
      },
      error,
    );
  let link = join();
  const refresh = () => {
    if (!writing) {
      rescan = true;
      queue();
    }
  };
  const changes = doc.watchRecords(board.id, ({ keys, reset }) => {
    stale ||= reset || keys.some((key) => key.startsWith("revision:"));
    if (writing) {
      return;
    }
    if (reset) {
      refresh();
      return;
    }
    for (const key of keys) {
      if (key.startsWith("live:shape:")) {
        pending.add(key);
      }
    }
    if (waiting.size) {
      const touched = new Set(keys);
      for (const [shape, image] of waiting) {
        if (touched.has(image)) {
          pending.add(shape);
        }
      }
    }
    queue();
  });
  const off = doc.onDidChange(({ changed, removed }) => {
    if (
      !writing &&
      (changed.includes(board.id) || removed.includes(board.id))
    ) {
      queue();
    }
  });
  const stop = editor.onEdit(schedule);
  const end = editor.onEditEnd(() => {
    if (paused || disposed) {
      return;
    }
    // Deliver the final point without waiting out the drag throttle.
    if (flushTimer !== undefined) {
      try {
        flush(true);
      } catch (reason) {
        error(reason);
      }
    }
    // The throttle belongs to this drag. A quick second stroke gets its
    // first visible point immediately, even after a release-time write.
    lastWrite = -Infinity;
    if (deferred.size || shared.skipped.size) {
      for (const key of deferred) {
        pending.add(key);
      }
      queue();
    }
  });
  return {
    flush,
    alone: () => link.alone(),
    absent: () => link.absent(),
    older: () => link.older(),
    release: () => link.release(),
    /** The right to write this note was taken away or came back. */
    recheck() {
      if (!active()) {
        return;
      }
      if (doc.canWrite && link.ended()) {
        link.disconnect();
        link = join();
      }
      if (!paused) {
        try {
          flush();
        } catch (reason) {
          error(reason);
        }
      }
    },
    /** While paused: applies what arrived, and tells whether anything did. */
    take,
    waitingForImage: () => waiting.size > 0,
    async pause() {
      await reading;
      flush();
      if (deferred.size) {
        shared.read([...deferred]);
        if (deferred.size) {
          throw Error(
            "Finish editing this shape to apply the other editor’s changes.",
          );
        }
      }
      paused = true;
      clearTimeout(flushTimer);
      flushTimer = undefined;
    },
    resume() {
      if (!disposed) {
        paused = false;
        refresh();
        // A background PNG export never disables the drawing surface.
        // Publish any input that arrived while the snapshot was in flight.
        schedule();
      }
    },
    finish: shared.finish,
    saved(next: string[]) {
      heads = next;
      // Deleted images may be restored with Undo after the snapshot. Their
      // bytes must be sent again if the new PNG no longer contains them.
      knownFiles.clear();
      for (const shape of editor.elements()) {
        if (!shape.isDeleted && shape.fileId) {
          knownFiles.add(shape.fileId);
        }
      }
      observed.clear();
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      clearTimeout(flushTimer);
      changes.dispose();
      off.dispose();
      stop();
      end();
      link.disconnect();
    },
  };
}

// Initial loading and incremental updates share validation, reconciliation
// and the observed versions used to guard preview replacement.
function sharedDrawing(doc: DocHandle, id: string, editor: BoardEditor) {
  const records = doc.records(id);
  const session = crypto.randomUUID();
  const keys = () => records.keys().filter((key) => key.startsWith("live:"));
  const sent = new Map<string, string>();
  const knownFiles = new Set<string>();
  for (const shape of editor.elements()) {
    if (!shape.isDeleted && shape.fileId) {
      knownFiles.add(shape.fileId);
    }
  }
  const observed = new Map<string, string>();
  const waiting = new Map<string, string>();
  const deferred = new Set<string>();
  // Shapes of a new base that this person was just editing.
  const skipped = new Map<string, LiveElement>();
  let skippedFiles: LiveFile[] = [];
  // Somebody saved the board. Keep what is newer here, take over the rest,
  // and work out again what the others still have to receive.
  function rebase(saved: Saved) {
    const base = new Map(saved.elements.map((shape) => [shape.id, shape]));
    const shared = new Map<string, Set<string>>();
    knownFiles.clear();
    skipped.clear();
    for (const id of Object.keys(saved.files)) {
      knownFiles.add(id);
    }
    for (const key of keys()) {
      if (key.startsWith("live:image:")) {
        knownFiles.add(key.slice(11));
        continue;
      }
      const shape = records.get(key) as LiveElement | undefined;
      if (shape && typeof shape.id === "string") {
        const stamps = shared.get(shape.id) ?? new Set();
        shared.set(shape.id, stamps.add(stamp(shape)));
      }
    }
    const changes: LiveElement[] = [];
    const change = (next: LiveElement) => {
      if (editor.isEditingElement(next.id)) {
        skipped.set(next.id, next);
      } else {
        changes.push(next);
      }
    };
    const local = new Set<string>();
    for (const shape of editor.elements()) {
      const { id } = shape;
      const next = base.get(id);
      local.add(id);
      if (next) {
        if (stamp(next) !== stamp(shape) && next.version >= shape.version) {
          change(next);
        }
      } else if (
        !shape.isDeleted &&
        !shared.has(id) &&
        sent.get(id) === stamp(shape)
      ) {
        // The others had this version, and it is not in what they saved.
        change({ ...shape, isDeleted: true, version: shape.version + 1 });
      }
    }
    changes.push(...saved.elements.filter(({ id }) => !local.has(id)));
    const files = (shapes: Iterable<LiveElement>) =>
      [...shapes].flatMap(
        ({ fileId }) => (fileId && saved.files[fileId]) || [],
      );
    skippedFiles = files(skipped.values());
    if (changes.length) {
      editor.receive(changes, files(changes));
    }
    for (const shape of editor.elements()) {
      const { id } = shape;
      const next = base.get(id);
      const version = stamp(shape);
      if (
        (next && stamp(next) === version) ||
        shared.get(id)?.has(version) ||
        (shape.isDeleted && !next && !shared.has(id))
      ) {
        sent.set(id, version);
      } else if (!skipped.has(id)) {
        sent.delete(id);
      }
    }
  }
  function settle() {
    const ready = [...skipped.values()].filter(
      ({ id }) => !editor.isEditingElement(id),
    );
    if (!ready.length) {
      return;
    }
    // What this person has changed meanwhile was not meant by a deletion.
    const versions = new Map(editor.elements().map((s) => [s.id, s.version]));
    editor.receive(
      ready.filter(
        ({ id, isDeleted, version }) =>
          !isDeleted || versions.get(id) === version - 1,
      ),
      skippedFiles,
    );
    for (const shape of editor.elements()) {
      const next = skipped.get(shape.id);
      if (next && stamp(next) === stamp(shape)) {
        sent.set(shape.id, stamp(shape));
      }
    }
    for (const { id } of ready) {
      skipped.delete(id);
    }
  }
  /** True if there was anything new. */
  function read(dirty?: string[]) {
    settle();
    if (!dirty) {
      waiting.clear();
      deferred.clear();
    }
    const changes: LiveElement[] = [];
    const files: Record<string, LiveFile> = Object.create(null);
    const batch = new Map<string, string>();
    for (const key of dirty ?? keys()) {
      if (
        !key.startsWith("live:shape:") ||
        key.startsWith(`live:shape:${session}:`)
      ) {
        continue;
      }
      waiting.delete(key);
      deferred.delete(key);
      const shape = records.get(key) as LiveElement;
      if (shape === undefined) {
        observed.delete(key);
        continue;
      }
      if (
        !shape ||
        typeof shape.id !== "string" ||
        !Number.isFinite(shape.version) ||
        !Number.isFinite(shape.versionNonce) ||
        !key.endsWith(":" + shape.id)
      ) {
        throw Error("Invalid live shape.");
      }
      if (observed.get(key) === stamp(shape)) {
        continue;
      }
      if (editor.isEditingElement(shape.id)) {
        deferred.add(key);
        continue;
      }
      // An offline peer may send a shape before its image. Keep unrelated
      // edits flowing, and don't mark this shape as safe to clear on save.
      if (shape.fileId && !shape.isDeleted) {
        const id = shape.fileId;
        const file =
          files[id] ??
          editor.files()[id] ??
          (records.get(`live:image:${id}`) as LiveFile);
        if (!file) {
          waiting.set(key, `live:image:${id}`);
          continue;
        }
        if (file.id !== id) {
          throw Error("Invalid shared image.");
        }
        files[id] = file;
      }
      batch.set(key, stamp(shape));
      changes.push(shape);
    }
    if (!changes.length) {
      return false;
    }
    // Validate before passing remote data to the editor. Different writers
    // may have concurrent versions of the same element.
    const byId = new Map<string, LiveElement>();
    for (const shape of changes) {
      const prev = byId.get(shape.id);
      if (
        !prev ||
        prev.version < shape.version ||
        (prev.version === shape.version &&
          prev.versionNonce > shape.versionNonce)
      ) {
        byId.set(shape.id, shape);
      }
    }
    const elements = [...byId.values()];
    const incoming = Object.values(files).filter(
      (file) => !knownFiles.has(file.id),
    );
    validateScene({ type: "excalidraw", elements, files });
    const payload = JSON.stringify([elements, ...incoming]);
    if (
      payload.length > maxBytes ||
      new TextEncoder().encode(payload).length > maxBytes
    ) {
      throw Error("These shared changes exceed the drawing limit.");
    }
    editor.receive(elements, incoming);
    for (const id of Object.keys(files)) {
      knownFiles.add(id);
    }
    for (const shape of editor.elements()) {
      if (byId.has(shape.id) && stamp(shape) === stamp(byId.get(shape.id)!)) {
        sent.set(shape.id, stamp(shape));
      }
    }
    for (const [key, version] of batch) {
      observed.set(key, version);
    }
    return true;
  }
  return {
    records,
    session,
    sent,
    knownFiles,
    waiting,
    deferred,
    observed,
    skipped,
    read,
    rebase,
    /**
     * Returns what clears the saved strokes. Strokes that arrived meanwhile
     * are an error, or with `partly` stay as changes to the new picture.
     */
    finish(partly = false) {
      if (!partly && waiting.size) {
        throw Error(
          "A shared image is still syncing. Try again or Save a copy.",
        );
      }
      const strokes: string[] = [];
      const images: string[] = [];
      const kept = new Set<string>();
      for (const key of keys()) {
        if (key.startsWith("live:image:")) {
          // An image can sync ahead of its shape. Do not remove bytes the
          // editor never received, even when saving another part of the board.
          if (knownFiles.has(key.slice(11))) {
            images.push(key);
          }
        } else if (key.startsWith("live:shape:")) {
          const shape = records.get(key) as LiveElement;
          if (observed.get(key) === stamp(shape)) {
            strokes.push(key);
          } else if (!partly) {
            throw Error(
              "Live changes arrived during save. Review them and save again.",
            );
          } else if (shape.fileId) {
            kept.add(`live:image:${shape.fileId}`);
          }
        }
      }
      return () => {
        for (const key of [...strokes, ...images]) {
          if (!kept.has(key)) {
            records.delete(key);
          }
        }
      };
    },
  };
}
