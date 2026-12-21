import type { DocHandle, PluginContext } from "@affine-ext/api";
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

const field = "ir.abnoos.excalidraw";
const stamp = (shape: LiveElement) => `${shape.version}:${shape.versionNonce}`;

// Capture the original versions before the first private edit, not when
// joining. Never retain references to mutable Excalidraw elements here.
export function liveBaseline(editor: BoardEditor) {
  return {
    shapes: new Map(editor.elements().map((shape) => [shape.id, stamp(shape)])),
    files: new Set(Object.keys(editor.files())),
  };
}

export function hasLiveChanges(doc: DocHandle, id: string) {
  const records = journal(doc, id);
  return (records.keys?.() ?? Object.keys(records.entries())).some((key) =>
    key.startsWith("live:"),
  );
}

// Awareness carries only presence. All drawing edits go through the document
// transaction so the normal write checks, offline queue and sync ACL apply.
function presence(
  canvas: Canvas,
  board: Board,
  editor: BoardEditor,
  active: () => boolean,
  report: (message: string) => void,
) {
  const awareness = canvas.store.awarenessStore.awareness;
  const session = crypto.randomUUID();
  let latest: Pointer | undefined;
  let lastPeers = "";
  let lastLabel = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const publish = () => {
    timer = undefined;
    if (active()) {
      awareness.setLocalStateField(field, {
        board: board.id,
        session,
        ...latest,
      });
    }
  };
  const unsubscribe = editor.onPointer((event) => {
    latest = event;
    timer ??= setTimeout(publish, 33);
  });
  const update = () => {
    if (!active()) {
      return;
    }
    const peers: Participant[] = [];
    for (const [client, state] of awareness.getStates()) {
      const peer = state[field];
      if (client === awareness.clientID || peer?.board !== board.id) {
        continue;
      }
      const username =
        typeof state.user?.name === "string" && state.user.name.trim()
          ? state.user.name.slice(0, 100)
          : `Editor ${client}`;
      const person: Participant = { id: String(client), username };
      if (
        Number.isFinite(peer.pointer?.x) &&
        Number.isFinite(peer.pointer?.y)
      ) {
        person.pointer = {
          x: peer.pointer.x,
          y: peer.pointer.y,
          tool: peer.pointer.tool === "laser" ? "laser" : "pointer",
        };
        person.button = peer.button === "down" ? "down" : "up";
      }
      peers.push(person);
    }
    const signature = JSON.stringify(peers);
    if (signature === lastPeers) {
      return;
    }
    lastPeers = signature;
    editor.participants(peers);
    const label = peers.length
      ? `Live · ${peers.map((p) => p.username).join(", ")}`
      : "Live · waiting for others";
    if (label !== lastLabel) {
      lastLabel = label;
      report(label);
    }
  };
  const changed = ({
    added,
    updated,
    removed,
  }: Record<"added" | "updated" | "removed", number[]>) => {
    if (
      [...added, ...updated, ...removed].some((id) => id !== awareness.clientID)
    ) {
      update();
    }
  };
  awareness.on("change", changed);
  publish();
  update();
  return () => {
    clearTimeout(timer);
    unsubscribe();
    awareness.off("change", changed);
    if (awareness.getLocalState()?.[field]?.session === session) {
      awareness.setLocalStateField(field, null);
    }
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
  baseline: ReturnType<typeof liveBaseline>,
) {
  const { check } = guardWrite(ctx, doc, canvas, alive, board);
  const records = journal(doc, board.id);
  const session = crypto.randomUUID();
  const keys = () =>
    (records.keys?.() ?? Object.keys(records.entries())).filter((key) =>
      key.startsWith("live:"),
    );
  const sent = new Map(baseline.shapes);
  const knownFiles = new Set(baseline.files);
  const observed = new Map<string, string>();
  let writing = false;
  let paused = false;
  let disposed = false;
  const pending = new Set<string>();
  const waiting = new Map<string, string>();
  let reading: Promise<void> | undefined;
  let rescan = true;
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  const active = () => !disposed && alive();
  function flush() {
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
      if (sent.get(shape.id) !== stamp(shape)) {
        changes.push(shape);
      }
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
    } finally {
      writing = false;
    }
  }
  function schedule() {
    if (!paused && !disposed && !flushTimer) {
      flushTimer = setTimeout(() => {
        try {
          flush();
        } catch (reason) {
          error(reason);
        }
      }, 65);
    }
  }
  function receive() {
    reading = undefined;
    if (!active() || paused) {
      return;
    }
    check();
    const dirty = rescan ? keys() : [...pending];
    if (rescan) {
      waiting.clear();
    }
    pending.clear();
    rescan = false;
    const changes: LiveElement[] = [];
    const files: Record<string, LiveFile> = Object.create(null);
    const batch = new Map<string, string>();
    for (const key of dirty) {
      if (
        !key.startsWith("live:shape:") ||
        key.startsWith(`live:shape:${session}:`)
      ) {
        continue;
      }
      waiting.delete(key);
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
  // Publish existing private changes before applying any queued remote ones.
  flush();
  const disconnect = presence(canvas, board, editor, active, report);
  // The host's change notification only names the block. Use the existing
  // Y.Map as a key hint; all data access still goes through DocHandle.
  const space = canvas.store.spaceDoc;
  const root = doc.records && space?.getMap(`ext:${field}:${board.id}`);
  const legacy = root && space.getMap(`ext:${field}`);
  const collect = ({ keysChanged }: { keysChanged: Set<string> }) => {
    if (!writing) {
      for (const key of keysChanged) {
        if (key.startsWith("live:shape:")) {
          pending.add(key);
        }
      }
      for (const [shape, image] of waiting) {
        if (keysChanged.has(image)) {
          pending.add(shape);
        }
      }
      queue();
    }
  };
  const refresh = () => {
    if (!writing) {
      rescan = true;
      queue();
    }
  };
  root?.observe(collect);
  legacy?.observeDeep(refresh);
  const off = doc.onDidChange(({ changed, removed }) => {
    if (
      !writing &&
      (changed.includes(board.id) || removed.includes(board.id))
    ) {
      if (root) {
        queue();
      } else {
        refresh();
      }
    }
  });
  const stop = editor.onEdit(schedule);
  queue();
  return {
    flush,
    async pause() {
      await reading;
      flush();
      paused = true;
      clearTimeout(flushTimer);
      flushTimer = undefined;
    },
    resume() {
      if (!disposed) {
        paused = false;
        refresh();
      }
    },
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
          records.delete(key);
        }
      };
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      clearTimeout(flushTimer);
      root?.unobserve(collect);
      legacy?.unobserveDeep(refresh);
      off.dispose();
      stop();
      disconnect();
    },
  };
}
