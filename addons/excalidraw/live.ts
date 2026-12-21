import type { DocHandle, PluginContext } from "@affine-ext/api";
import { guardWrite, type Board, type Canvas } from "./canvas";
import { journal } from "./history";
import {
  maxBytes,
  maxElements,
  readScene,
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
    timer ??= setTimeout(publish, 50);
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
    editor.participants(peers);
    report(
      peers.length
        ? `Live · ${peers.map((p) => p.username).join(", ")}`
        : "Live · waiting for others",
    );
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
  const received = new Map<string, string>();
  const observed = new Map<string, string>();
  let writing = false;
  let paused = false;
  let disposed = false;
  let reading: Promise<void> = Promise.resolve();
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  const active = () => !disposed && alive();
  function flush() {
    clearTimeout(flushTimer);
    flushTimer = undefined;
    if (!active()) {
      return;
    }
    check();
    const changes = editor
      .elements()
      .filter((shape) => sent.get(shape.id) !== stamp(shape));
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
      editor.elements().filter((shape) => !shape.isDeleted).length >
        maxElements ||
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
      }, 120);
    }
  }
  async function receive() {
    if (!active() || paused) {
      return;
    }
    check();
    const changes: LiveElement[] = [];
    const files: Record<string, LiveFile> = Object.create(null);
    const batch = new Map<string, string>();
    for (const key of keys()) {
      if (
        !key.startsWith("live:shape:") ||
        key.startsWith(`live:shape:${session}:`)
      ) {
        continue;
      }
      const shape = records.get(key) as LiveElement;
      if (
        !shape ||
        typeof shape.id !== "string" ||
        !Number.isFinite(shape.version) ||
        !Number.isFinite(shape.versionNonce) ||
        !key.endsWith(":" + shape.id)
      ) {
        throw Error("Invalid live shape.");
      }
      if (received.get(key) === stamp(shape)) {
        continue;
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
    for (const shape of elements) {
      if (shape.fileId && !shape.isDeleted) {
        const file =
          editor.files()[shape.fileId] ??
          (records.get(`live:image:${shape.fileId}`) as LiveFile);
        if (file?.id !== shape.fileId) {
          throw Error("A shared image is still syncing.");
        }
        files[shape.fileId] = file;
      }
    }
    await readScene(
      new Blob([JSON.stringify({ type: "excalidraw", elements, files })]),
    );
    if (!active() || paused) {
      return;
    }
    check();
    editor.receive(
      elements,
      Object.values(files).filter((file) => !knownFiles.has(file.id)),
    );
    for (const id of Object.keys(files)) {
      knownFiles.add(id);
    }
    for (const shape of editor.elements()) {
      if (byId.has(shape.id) && stamp(shape) === stamp(byId.get(shape.id)!)) {
        sent.set(shape.id, stamp(shape));
      }
    }
    for (const [key, version] of batch) {
      received.set(key, version);
      observed.set(key, version);
    }
  }
  const queue = () => {
    reading = reading.then(receive).catch(error);
  };
  // Publish existing private changes before applying any queued remote ones.
  flush();
  const disconnect = presence(canvas, board, editor, active, report);
  const off = doc.onDidChange(({ changed, removed }) => {
    if (
      !writing &&
      (changed.includes(board.id) || removed.includes(board.id))
    ) {
      queue();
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
        queue();
      }
    },
    finish() {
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
      disposed = true;
      clearTimeout(flushTimer);
      off.dispose();
      stop();
      disconnect();
    },
  };
}
