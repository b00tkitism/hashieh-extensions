import type {
  BlobState,
  Disposable,
  DocHandle,
  PluginContext,
} from "@hashieh-ext/api";
import {
  boardAt,
  needsRepair,
  originalDrawing,
  title,
  type Board,
  type Canvas,
} from "./canvas";
import { drafts, drawingName, type Draft, type Recovery } from "./drafts";
import { history, replay } from "./history";
import { hasLiveChanges } from "./live";

type Edit = (
  board?: Board,
  file?: File,
  recovery?: Recovery,
  name?: string,
) => void;

// The editor runs in its own frame, so instanceof cannot identify its errors.
export const message = (reason: unknown) =>
  (reason as Error | undefined)?.message || String(reason);

export function uploadLabel(state: BlobState) {
  if (state.uploading || state.downloading) {
    return "Syncing";
  }
  if (state.errorMessage || state.overSize) {
    return `Failed · ${state.errorMessage || "File too large"}${state.retryAt ? ` · retry ${new Date(state.retryAt).toLocaleTimeString()}` : ""}`;
  }
  if (state.needDownload) {
    return "Waiting for download";
  }
  if (state.confirmed && !state.needUpload) {
    return "Synced";
  }
  return "Local · upload unconfirmed";
}

export function boardTools(
  ctx: PluginContext,
  doc: DocHandle,
  board: Board,
  row: HTMLElement,
  status: HTMLElement,
  edit: Edit,
  writable: boolean,
) {
  const records = doc.records(board.id);
  const { revisions, heads } = history(records);
  const label = document.createElement("small");
  const retry = document.createElement("button");
  retry.textContent = "Retry upload";
  retry.hidden = true;
  const warnings = [
    heads.length > 1 ? `${heads.length} versions to merge` : "",
    hasLiveChanges(doc, board.id) ? "Live changes" : "",
  ].filter(Boolean);
  let subscription: Disposable | undefined;
  function watch(key: string) {
    subscription?.dispose();
    const show = (text: string) => {
      label.textContent = [text, ...warnings].join(" · ");
    };
    const legacy = needsRepair({ ...board, sourceId: key });
    show(legacy ? "Needs repair" : "Upload unconfirmed");
    retry.hidden = true;
    retry.onclick = async () => {
      retry.disabled = true;
      try {
        if (boardAt(doc, board.id)?.sourceId !== key || !doc.canWrite) {
          throw Error("The board changed. Reopen Whiteboards.");
        }
        await ctx.storage.blobs.retry(key);
      } catch (reason) {
        status.textContent = message(reason);
      } finally {
        retry.disabled = false;
      }
    };
    subscription = ctx.storage.blobs.watch(key, (state) => {
      show(`${legacy ? "Needs repair · " : ""}${uploadLabel(state)}`);
      retry.hidden =
        !writable ||
        legacy ||
        state.uploading ||
        !(state.errorMessage || state.needUpload);
    });
  }
  watch(board.sourceId);
  row.append(retry, label);
  if (revisions.size) {
    const details = document.createElement("details");
    details.className = "ba-board-history";
    const summary = document.createElement("summary");
    summary.textContent = `History (${revisions.size})`;
    details.append(summary);
    details.ontoggle = () => {
      if (!details.open || details.childElementCount > 1) {
        return;
      }
      for (const rev of [...revisions.values()].sort(
        (a, b) => b.time - a.time,
      )) {
        const restore = document.createElement("button");
        const date = rev.time
          ? new Date(rev.time).toLocaleString()
          : "Original";
        restore.textContent = `Open copy · ${date} · ${rev.name}${heads.includes(rev.id) ? " · latest" : ""}`;
        restore.disabled = !writable;
        restore.onclick = async () => {
          try {
            const scene = await replay(records, [rev.id]);
            if (row.isConnected) {
              edit(
                undefined,
                undefined,
                { scene },
                `${rev.name || title(board)} (restored)`,
              );
            }
          } catch (reason) {
            status.textContent = message(reason);
          }
        };
        details.append(restore);
      }
    };
    row.append(details);
  }
  return { watch, dispose: () => subscription?.dispose() };
}

export function draftBoard(doc: DocHandle, canvas: Canvas, draft: Draft) {
  const old = draft.original;
  if (!old) {
    return;
  }
  const current = boardAt(doc, old.id);
  if (
    current &&
    !canvas.locked(old.id) &&
    canvas.contains(old.id) &&
    old.sourceId === current.sourceId &&
    current.caption === old.caption &&
    JSON.stringify(history(doc.records(current.id)).heads) ===
      JSON.stringify(old.heads)
  ) {
    return current;
  }
}

const drawingFile = (scene: string) =>
  new Blob([scene], { type: "application/json" });

/** Somebody took the access to the note away while this person was drawing. */
export function offerExport(ctx: PluginContext, name: string, scene: string) {
  ctx.ui.openPanel("Keep your drawing?", (el, surface) => {
    const text = document.createElement("p");
    text.textContent =
      "You no longer have access to this note. Export your drawing now if you want to keep it.";
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    const save = ctx.ui.controls.button("Export", { kind: "primary" });
    save.onclick = async () => {
      try {
        const result = await ctx.files.save(
          drawingName(name),
          drawingFile(scene),
        );
        if (result === "saved") {
          surface.close();
        } else if (result === "started") {
          status.textContent = "Check that the file is there, then close this.";
        }
      } catch (reason) {
        status.textContent = message(reason);
      }
    };
    el.append(text, status, ctx.ui.controls.footer([save]));
    return { dispose: () => el.replaceChildren() };
  });
}

export async function showDrafts(
  ctx: PluginContext,
  doc: DocHandle,
  canvas: Canvas,
  el: HTMLElement,
  status: HTMLElement,
  edit: Edit,
  writable: boolean,
) {
  const store = await drafts(ctx, doc.id);
  const list = await store.list();
  for (const draft of list.sort((a, b) => b.updated - a.updated)) {
    const row = document.createElement("div");
    row.className = "ba-board-row";
    const restore = document.createElement("button");
    restore.textContent = `${writable ? "Recover" : "Export"} draft · ${draft.name || "Untitled"} · ${new Date(draft.updated).toLocaleString()}`;
    const discard = document.createElement("button");
    discard.textContent = "Discard draft";
    restore.onclick = async () => {
      try {
        const scene = await store.get(draft);
        if (!scene) {
          throw Error("Draft no longer available.");
        }
        if (!writable) {
          await ctx.files.save(drawingName(draft.name), drawingFile(scene));
        } else if (el.isConnected) {
          edit(
            draftBoard(doc, canvas, draft),
            undefined,
            { draft, scene },
            draft.name,
          );
        }
      } catch (reason) {
        status.textContent = message(reason);
      }
    };
    discard.onclick = async () => {
      if (
        (await ctx.ui.confirm("Permanently discard this local draft?")) &&
        el.isConnected
      ) {
        try {
          await store.remove(draft);
          row.remove();
        } catch (reason) {
          status.textContent = message(reason);
        }
      }
    };
    row.append(restore, discard);
    el.append(row);
  }
}

// Old, superseded PNGs may no longer be referenced by an image block.
// Verify the digest and embedded scene before offering an independent copy.
export function legacyQueue(
  ctx: PluginContext,
  el: HTMLElement,
  status: HTMLElement,
  boards: Board[],
  edit: Edit,
) {
  const { blobs } = ctx.storage;
  const scan = document.createElement("button");
  scan.textContent = "Find older local drawings";
  el.append(scan);
  scan.onclick = async () => {
    scan.disabled = true;
    const known = new Set(boards.map((b) => b.sourceId));
    try {
      const files = await blobs.listLocal();
      const keys = new Set(files.map((item) => item.key));
      let found = 0;
      for (const { key, mime } of files) {
        if (!el.isConnected) {
          return;
        }
        if (
          !/^[a-f0-9]{64}$/.test(key) ||
          known.has(key) ||
          mime !== "image/png"
        ) {
          continue;
        }
        const native = btoa(
          key.replace(/../g, (pair) => String.fromCharCode(parseInt(pair, 16))),
        )
          .replace(/\+/g, "-")
          .replace(/\//g, "_");
        if (keys.has(native)) {
          continue;
        }
        const png = await originalDrawing(ctx, key).catch(() => undefined);
        if (!png || !el.isConnected) {
          continue;
        }
        found++;
        const row = document.createElement("div");
        row.className = "ba-board-row";
        const preview = document.createElement("button");
        preview.textContent = `Open local copy · ${key.slice(0, 10)} · ${Math.ceil(png.size / 1024)} KiB`;
        preview.onclick = async () => {
          try {
            const file = await originalDrawing(ctx, key);
            if (el.isConnected) {
              edit(
                undefined,
                new File([file], `Recovered ${key.slice(0, 10)}.png`),
              );
            }
          } catch (reason) {
            status.textContent = message(reason);
          }
        };
        const queue = document.createElement("button");
        queue.textContent = "Queue original";
        queue.onclick = async () => {
          queue.disabled = true;
          try {
            const input = await originalDrawing(ctx, key);
            if (el.isConnected) {
              await blobs.put(input);
              queue.textContent = "Queued";
            }
          } catch (reason) {
            queue.disabled = false;
            status.textContent = message(reason);
          }
        };
        row.append(preview, queue);
        el.append(row);
      }
      status.textContent = found
        ? "Older local drawings in this workspace. Open and save a copy to keep a drawing on this canvas."
        : "No additional local drawings need repair.";
    } catch (reason) {
      status.textContent = message(reason);
      scan.disabled = false;
    }
  };
}
