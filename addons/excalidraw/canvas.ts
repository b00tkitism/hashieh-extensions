import type {
  Canvas,
  CanvasBounds,
  CanvasPoint,
  DocHandle,
  PluginContext,
} from "@hashieh-ext/api";
import { readScene, type Drawing } from "./scene";
import { history, type prepareRevision } from "./history";

export type { Canvas };
type Occupied = { x: number; y: number; w: number; h: number };
export type Board = {
  id: string;
  caption: string;
  sourceId: string;
  bounds: CanvasBounds;
};
export const prefix = "Excalidraw: ";

export function title(board: Board) {
  return board.caption.replace(/^Excalidraw: /, "") || "Whiteboard";
}

export function boardAt(doc: DocHandle, id: string): Board | undefined {
  const image = doc.image(id);
  if (
    image &&
    (image.caption.startsWith(prefix) ||
      doc.records(id).get("source") === image.sourceId)
  ) {
    return { id, ...image };
  }
}

export function listBoards(doc: DocHandle, canvas: Canvas) {
  return canvas.blocks("affine:image").flatMap((id) => boardAt(doc, id) ?? []);
}

// Keep the current position and user-applied scale on edit. New boards
// occupy separate spaces even if the viewport hasn't moved.
export function place(
  center: CanvasPoint,
  aspect: number,
  others: Occupied[],
  old?: Board,
): CanvasBounds {
  if (!Number.isFinite(aspect) || aspect <= 0) {
    throw Error("The drawing has no visible area.");
  }
  if (old) {
    const [x, y, w, h] = old.bounds;
    const width = Math.min(Math.max(w, h), Math.max(w, h) * aspect);
    return [x, y, width, width / aspect];
  }
  const width = Math.min(480, 360 * aspect);
  const height = width / aspect;
  let x = center[0] - width / 2;
  const y = center[1] - height / 2;
  for (const { x: left, y: top, w, h } of others.toSorted(
    (a, b) => a.x - b.x,
  )) {
    if (
      left < x + width + 24 &&
      x < left + w + 24 &&
      top < y + height + 24 &&
      y < top + h + 24
    ) {
      x = left + w + 24;
    }
  }
  return [x, y, width, height];
}

export function reveal(canvas: Canvas, [x, y, w, h]: CanvasBounds) {
  const view = canvas.viewport();
  const zoom = Math.min(
    view.zoom,
    (view.width * 0.8) / w,
    (view.height * 0.75) / h,
  );
  if (zoom > 0) {
    canvas.setViewport([x + w / 2, y + h / 2], zoom);
  }
}

export const readOnly = "You can no longer edit this note.";

export function guardWrite(...args: Parameters<typeof checkWrite>) {
  const check = () => checkWrite(...args);
  check();
  return { check };
}

export function checkWrite(
  ctx: PluginContext,
  doc: DocHandle,
  canvas: Canvas,
  alive: () => boolean,
  original?: Board,
) {
  const ws = ctx.workspaces.current;
  if (
    !alive() ||
    ctx.signal.aborted ||
    !canvas.active ||
    ws?.id !== canvas.workspaceId ||
    ws?.activeDocId !== doc.id ||
    canvas.docId !== doc.id
  ) {
    throw Error("The original canvas is no longer editable.");
  }
  if (canvas.readonly || !doc.canWrite) {
    throw Error(readOnly);
  }
  if (!original) {
    return;
  }
  const current = boardAt(doc, original.id);
  if (
    !current ||
    current.sourceId !== original.sourceId ||
    current.caption !== original.caption ||
    !canvas.contains(current.id) ||
    canvas.locked(current.id)
  ) {
    throw Error(
      "This board changed, moved or was locked. Save a copy to keep your edits.",
    );
  }
  return current;
}

export function needsRepair(board: Board) {
  return /^[a-f0-9]{64}$/.test(board.sourceId);
}

// The original plugin writer used a hex digest. The only copy of the
// editable PNG may be on this device. Preserve its bytes and geometry.
export async function repairBoard(
  ctx: PluginContext,
  doc: DocHandle,
  canvas: Canvas,
  board: Board,
  alive: () => boolean,
) {
  const { check } = guardWrite(ctx, doc, canvas, alive, board);
  if (!needsRepair(board)) {
    throw Error("This board already uses native sync.");
  }
  const png = await originalDrawing(ctx, board.sourceId);
  check();
  const sourceId = await canvas.storeImage(
    doc,
    png.slice(0, png.size, "image/png"),
  );
  check();
  doc.transact(() => {
    canvas.replaceImageSource(doc, board.id, sourceId);
    doc.records(board.id).set("source", sourceId);
  });
  return sourceId;
}

export async function originalDrawing(ctx: PluginContext, key: string) {
  const png = await ctx.storage.blobs.get(key);
  if (!png) {
    throw Error("Choose Repair sync on the device where you saved this board.");
  }
  if (new Uint8Array(await png.slice(0, 1).arrayBuffer())[0] !== 137) {
    throw Error("The original editable PNG is missing.");
  }
  await readScene(png);
  const digest = await crypto.subtle.digest("SHA-256", await png.arrayBuffer());
  const hex = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  if (hex !== key) {
    throw Error("The stored PNG does not match the original drawing.");
  }
  return png;
}

export async function saveBoard(
  ctx: PluginContext,
  doc: DocHandle,
  canvas: Canvas,
  drawing: Drawing,
  name: string,
  alive: () => boolean,
  original?: Board,
  revision?: Awaited<ReturnType<typeof prepareRevision>>,
  finishLive?: () => () => void,
) {
  const { check } = guardWrite(ctx, doc, canvas, alive, original);
  const sourceId = await canvas.storeImage(doc, drawing.png);
  // Blob storage is asynchronous. Recheck the board and permissions in
  // the same turn as the synchronous document transaction.
  const current = check();
  const clearLive = finishLive?.();
  if (
    current &&
    revision?.heads &&
    JSON.stringify(history(doc.records(current.id)).heads) !==
      JSON.stringify(revision.heads)
  ) {
    throw Error(
      "This board has new revisions. Save a copy to keep your edits.",
    );
  }
  const bounds = place(
    canvas.viewport().center,
    drawing.width / drawing.height,
    current ? [] : canvas.bounds(),
    current,
  );
  const caption = prefix + (name.trim().slice(0, 100) || "Whiteboard");
  const image = { caption, sourceId, size: drawing.png.size, bounds };
  let id: string;
  doc.transact(() => {
    if (current) {
      id = current.id;
      canvas.updateImage(doc, id, image);
    } else {
      id = canvas.insertImage(doc, image);
    }
    // A native caption edit can remove the prefix. Duplicates and imports
    // can still be recognized by caption even without this optional marker.
    doc.records(id).set("source", sourceId);
    revision?.write(doc.records(id), sourceId, caption.slice(prefix.length));
    clearLive?.();
  });
  return { id: id!, bounds, sourceId, caption };
}
