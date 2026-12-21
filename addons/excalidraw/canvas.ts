import type { DocHandle, PluginContext } from "@affine-ext/api";
import type { EditorHost } from "@blocksuite/affine/std";
import type {
  GfxController,
  GfxBlockElementModel,
} from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index";
import { readScene, type Drawing } from "./scene";
import { history, journal, type prepareRevision } from "./history";

type Point = [number, number];
type Occupied = { x: number; y: number; w: number; h: number };
type Bounds = [number, number, number, number];
export type Board = {
  id: string;
  caption: string;
  sourceId: string;
  bounds: Bounds;
};
export type Canvas = {
  root: HTMLElement;
  gfx: GfxController;
  host: EditorHost;
  store: EditorHost["store"];
};
const prefix = "Excalidraw: ";

export function title(board: Board) {
  return board.caption.replace(/^Excalidraw: /, "") || "Whiteboard";
}

export function activeCanvas(ctx: PluginContext) {
  const ws = ctx.workspaces.current;
  for (const root of document.querySelectorAll<
    HTMLElement & { gfx: GfxController }
  >("affine-edgeless-root")) {
    const host = root.closest("editor-host");
    if (
      ws &&
      host &&
      host.store.workspace.id === ws.id &&
      host.store.id === ws.activeDocId &&
      root.getClientRects().length &&
      root.gfx?.surface &&
      host.store === root.gfx.doc
    ) {
      return { root, gfx: root.gfx, host, store: host.store };
    }
  }
}

export function boardAt(doc: DocHandle, id: string): Board | undefined {
  const block = doc.block(id);
  if (block?.flavour !== "affine:image") {
    return;
  }
  const { caption, sourceId, xywh } = block.props;
  if (
    typeof caption !== "string" ||
    typeof sourceId !== "string" ||
    typeof xywh !== "string" ||
    (!caption.startsWith(prefix) && doc.ext(id).get("source") !== sourceId)
  ) {
    return;
  }
  try {
    const bounds = JSON.parse(xywh);
    if (
      Array.isArray(bounds) &&
      bounds.length === 4 &&
      bounds.every(Number.isFinite) &&
      bounds[2] > 0 &&
      bounds[3] > 0
    ) {
      return { id, caption, sourceId, bounds: bounds as Bounds };
    }
  } catch {
    // Ignore a malformed native image without hiding the other boards.
  }
}

export function listBoards(doc: DocHandle, canvas: Canvas) {
  const surface = canvas.gfx.surface;
  if (!surface) {
    return [];
  }
  return surface.children
    .filter((block) => block.flavour === "affine:image")
    .flatMap(({ id }) => boardAt(doc, id) ?? []);
}

export function locked(canvas: Canvas, id: string) {
  return (
    canvas.gfx.getElementById<GfxBlockElementModel>(id)?.isLocked() !== false
  );
}

export function watchClicks(ctx: PluginContext, show: (id: string) => void) {
  const options = { capture: true, signal: ctx.signal, passive: true };
  let down:
    | {
        x: number;
        y: number;
        pointer: number;
        root: HTMLElement;
        id: string;
        time: number;
      }
    | undefined;
  const clear = () => {
    down = undefined;
  };
  document.addEventListener(
    "pointerdown",
    (event) => {
      clear();
      if (
        !event.isPrimary ||
        event.button ||
        event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        !(event.target instanceof Element) ||
        !event.target.closest("affine-edgeless-root") ||
        event.target.closest(
          "button, input, textarea, [role=button], [contenteditable=true], .handle",
        )
      ) {
        return;
      }
      const canvas = activeCanvas(ctx);
      if (
        !canvas ||
        !event.composedPath().includes(canvas.root) ||
        canvas.host.store.readonly
      ) {
        return;
      }
      const { gfx, root } = canvas;
      if (
        gfx.tool.currentToolName$.peek() !== "default" ||
        gfx.keyboard.spaceKey$.peek()
      ) {
        return;
      }
      const { clientX: x, clientY: y } = event;
      const point = gfx.viewport.toModelCoordFromClientCoord([x, y]);
      const hit = gfx.getElementByPoint(...point);
      if (
        hit &&
        "flavour" in hit &&
        hit.flavour === "affine:image" &&
        !hit.isLocked()
      ) {
        down = {
          x,
          y,
          pointer: event.pointerId,
          root,
          id: hit.id,
          time: event.timeStamp,
        };
      }
    },
    options,
  );
  const moved = (event: PointerEvent) => {
    if (
      down &&
      (event.pointerId !== down.pointer ||
        Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5)
    ) {
      clear();
    }
  };
  document.addEventListener("pointermove", moved, options);
  document.addEventListener("pointercancel", clear, options);
  document.addEventListener(
    "pointerup",
    (event) => {
      moved(event);
      const press = down;
      clear();
      if (
        press &&
        event.timeStamp - press.time < 500 &&
        press.root === activeCanvas(ctx)?.root
      ) {
        show(press.id);
      }
    },
    options,
  );
}

// Keep the current position and user-applied scale on edit. New boards
// occupy separate spaces even if the viewport hasn't moved.
export function place(
  center: Point,
  aspect: number,
  others: Occupied[],
  old?: Board,
): Bounds {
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

export function reveal(canvas: Canvas, [x, y, w, h]: Bounds) {
  const view = canvas.gfx.viewport;
  const zoom = Math.min(
    view.zoom,
    (view.width * 0.8) / w,
    (view.height * 0.75) / h,
  );
  view.setViewport(zoom, [x + w / 2, y + h / 2]);
}

export function guardWrite(
  ctx: PluginContext,
  doc: DocHandle,
  canvas: Canvas,
  alive: () => boolean,
  original?: Board,
) {
  const { host, gfx, root, store } = canvas;
  const surface = gfx.surface;
  if (!surface) {
    throw Error("The original canvas is no longer editable.");
  }
  const check = () => {
    const ws = ctx.workspaces.current;
    if (
      !alive() ||
      ctx.signal.aborted ||
      gfx.surface !== surface ||
      gfx.doc !== store ||
      !root.isConnected ||
      !host.isConnected ||
      host.store !== store ||
      ws?.id !== store.workspace.id ||
      ws?.activeDocId !== doc.id ||
      store.id !== doc.id ||
      store.readonly ||
      !doc.canWrite
    ) {
      throw Error("The original canvas is no longer editable.");
    }
    if (!original) {
      return;
    }
    const current = boardAt(doc, original.id);
    if (
      !current ||
      current.sourceId !== original.sourceId ||
      current.caption !== original.caption ||
      store.getParent(current.id)?.id !== surface.id ||
      locked(canvas, current.id)
    ) {
      throw Error(
        "This board changed, moved or was locked. Save a copy to keep your edits.",
      );
    }
    return current;
  };
  check();
  return { check, surface };
}

export function needsRepair(board: Board) {
  return /^[a-f0-9]{64}$/.test(board.sourceId);
}

// V9's original plugin blob writer used a hex digest. AFFiNE accepts only
// its native image key. The only copy of the PNG may be on this device.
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
  const sourceId = await canvas.store.blobSync.set(png);
  check();
  doc.transact(() => {
    canvas.store.updateBlock(board.id, { sourceId });
    doc.ext(board.id).set("source", sourceId);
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
  const { check, surface } = guardWrite(ctx, doc, canvas, alive, original);
  const { gfx, store } = canvas;
  // Use the native image writer even on V9 hosts with the original blob API.
  const sourceId = await store.blobSync.set(drawing.png);
  // Blob storage is asynchronous. Recheck the original document, board and
  // permissions in the same turn as the synchronous BlockSuite transaction.
  const current = check();
  const clearLive = finishLive?.();
  if (
    current &&
    revision?.heads &&
    JSON.stringify(history(journal(doc, current.id)).heads) !==
      JSON.stringify(revision.heads)
  ) {
    throw Error(
      "This board has new revisions. Save a copy to keep your edits.",
    );
  }
  const { x, y } = gfx.viewport.center;
  // BlockSuite computes the outer bounds including rotation, for notes,
  // other images and vector shapes as well as our own boards.
  const bounds = place(
    [x, y],
    drawing.width / drawing.height,
    current ? [] : gfx.gfxElements.map((element) => element.elementBound),
    current,
  );
  const props = {
    caption: prefix + (name.trim().slice(0, 100) || "Whiteboard"),
    sourceId,
    size: drawing.png.size,
    xywh: JSON.stringify(bounds),
    width: bounds[2],
    height: bounds[3],
  };
  let id: string;
  doc.transact(() => {
    if (current) {
      id = current.id;
      store.updateBlock(id, props);
    } else {
      id = store.addBlock(
        "affine:image",
        { ...props, index: gfx.layer.generateIndex() },
        surface.id,
      );
    }
    // A native caption edit can remove the prefix. Duplicates and imports
    // can still be recognized by caption even without this optional marker.
    doc.ext(id).set("source", sourceId);
    revision?.write(
      journal(doc, id),
      sourceId,
      props.caption.slice(prefix.length),
    );
    clearLive?.();
  });
  // DocHandle transactions run synchronously. Keep the assigned block ID
  // so the first autosave can start sharing without reopening the editor.
  return { id: id!, bounds, sourceId, caption: props.caption };
}
