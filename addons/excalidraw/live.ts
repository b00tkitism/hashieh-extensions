import type { DocHandle, PluginContext, PresenceUpdate } from "@affine-ext/api";
import { guardWrite, type Board, type Canvas } from "./canvas";
import { journal } from "./history";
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

// Retain the presence format used by earlier whiteboard clients.
const channel = { scopeKey: "board" };
const stamp = (shape: LiveElement) => `${shape.version}:${shape.versionNonce}`;

export function hasLiveChanges(doc: DocHandle, id: string) {
  const records = journal(doc, id);
  return (records.keys?.() ?? Object.keys(records.entries())).some((key) =>
    key.startsWith("live:shape:"),
  );
}

// Replacing the PNG changes the base revision for anyone still drawing.
// While collaborating, persist the individual records and let the last
// editor refresh the PNG. Never publish presence just to read a drawing.
export function hasLivePeers(doc: DocHandle, id: string) {
  return doc.presence.peers(id, channel).length > 0;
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
  let latest: Pointer | undefined;
  let lastPeers = "";
  let lastLabel = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let renewal: ReturnType<typeof setTimeout> | undefined;
  let pulse = 0;
  let closed = false;
  const publish = (renew = false) => {
    clearTimeout(timer);
    timer = undefined;
    if (closed || !active()) {
      return;
    }
    try {
      if (renew) {
        // The sync worker forwards changed awareness data. An identical
        // cursor alone expires on the other editors after 30 seconds.
        session.update({ ...latest, pulse: ++pulse });
        renewal = setTimeout(publish, 10_000, true);
      } else if (latest) {
        session.update(latest);
      }
    } catch (reason) {
      closed = true;
      alone = false;
      clearTimeout(renewal);
      error(reason);
    }
  };
  const update = (event: PresenceUpdate) => {
    if (closed || !active()) {
      return;
    }
    alone = !event.peers.length && !event.disconnected.length;
    const peers: Participant[] = [];
    for (const { id, name, data } of event.peers) {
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
  const session = doc.presence.join(board.id, update, channel);
  const unsubscribe = editor.onPointer((event) => {
    if (closed) {
      return;
    }
    latest = event;
    timer ??= setTimeout(publish, 33);
  });
  // Older hosts lack the managed presence session and need their own pulse.
  if (!("active" in session)) {
    renewal = setTimeout(publish, 1000, true);
  }
  return {
    alone: () => alone && !closed && session.active !== false,
    disconnect() {
      closed = true;
      clearTimeout(timer);
      clearTimeout(renewal);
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
) {
  const { check } = guardWrite(ctx, doc, canvas, alive, board);
  const shared = sharedDrawing(doc, board.id, editor);
  const { records, session, sent, knownFiles, observed, waiting, deferred } =
    shared;
  // Load pending strokes before enabling input or announcing presence.
  // The initial scene is already shared; opening it must never echo it.
  shared.read();
  if (observed.size) {
    editor.fit();
  }
  for (const shape of editor.elements()) {
    sent.set(shape.id, stamp(shape));
  }
  let writing = false;
  let paused = false;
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
      doc.transact(() => {
        for (const [key, file] of files) {
          records.set(`live:image:${key}`, file);
        }
        for (const shape of changes) {
          // Separate writers keep their versions until the preview is saved.
          records.set(`live:shape:${session}:${shape.id}`, shape);
        }
      });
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
    check();
    const dirty = rescan ? undefined : [...pending];
    pending.clear();
    rescan = false;
    shared.read(dirty);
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
  const { alone, disconnect } = presence(
    doc,
    board,
    editor,
    active,
    report,
    error,
  );
  const refresh = () => {
    if (!writing) {
      rescan = true;
      queue();
    }
  };
  const changes = doc.watchRecords(board.id, ({ keys, legacy }) => {
    if (writing) {
      return;
    }
    if (legacy) {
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
    if (deferred.size) {
      for (const key of deferred) {
        pending.add(key);
      }
      queue();
    }
  });
  return {
    flush,
    alone,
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
    saved() {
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
      disconnect();
    },
  };
}

// Initial loading and incremental updates share validation, reconciliation
// and the observed versions used to guard preview replacement.
function sharedDrawing(doc: DocHandle, id: string, editor: BoardEditor) {
  const records = journal(doc, id);
  const session = crypto.randomUUID();
  const keys = () =>
    (records.keys?.() ?? Object.keys(records.entries())).filter((key) =>
      key.startsWith("live:"),
    );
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
  function read(dirty?: string[]) {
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
      return;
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
  }
  return {
    records,
    session,
    sent,
    knownFiles,
    waiting,
    deferred,
    observed,
    read,
    finish() {
      if (waiting.size) {
        throw Error(
          "A shared image is still syncing. Try again or Save a copy.",
        );
      }
      const current = keys();
      for (const key of current) {
        if (
          key.startsWith("live:shape:") &&
          observed.get(key) !== stamp(records.get(key) as LiveElement)
        ) {
          throw Error(
            "Live changes arrived during save. Review them and save again.",
          );
        }
      }
      return () => {
        for (const key of current) {
          // An image can sync ahead of its shape. Do not remove bytes the
          // editor never received, even when saving another part of the board.
          if (
            key.startsWith("live:shape:") ||
            (key.startsWith("live:image:") && knownFiles.has(key.slice(11)))
          ) {
            records.delete(key);
          }
        }
      };
    },
  };
}
