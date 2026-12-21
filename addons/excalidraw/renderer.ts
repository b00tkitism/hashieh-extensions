import type { Disposable } from "@affine-ext/api";
import type { InternalsContext } from "@affine-ext/internals";
import {
  activeCanvas,
  boardAt,
  listBoards,
  locked,
  needsRepair,
  repairBoard,
  reveal,
  title,
  watchClicks,
  type Board,
} from "./canvas";
import { editBoard } from "./dialog";
import type { Recovery } from "./drafts";
import { boardTools, legacyQueue, showDrafts } from "./recovery";

export function activate(ctx: InternalsContext) {
  let panel: Disposable | undefined;
  let drawing: ReturnType<typeof editBoard> | undefined;
  let generation = 0;
  const reset = () => {
    generation++;
    panel?.dispose();
    drawing?.dispose();
    panel = drawing = undefined;
  };
  ctx.onDispose(reset);
  ctx.workspaces.onDidClose(reset);
  ctx.docs.onDidChangeActive(reset);

  async function open(selected?: string) {
    if (drawing) {
      return;
    }
    const canvas = activeCanvas(ctx);
    if (!canvas) {
      ctx.ui.notify(
        "Switch this document to Edgeless to open its whiteboards.",
      );
      return;
    }
    const ticket = ++generation;
    const doc = await ctx.docs.current();
    if (
      ticket !== generation ||
      ctx.signal.aborted ||
      !doc ||
      activeCanvas(ctx)?.root !== canvas.root ||
      doc.id !== canvas.store.id ||
      canvas.host.store !== canvas.store
    ) {
      return;
    }
    const target = selected && boardAt(doc, selected);
    if (selected && !target) {
      return;
    }
    const boards = selected ? [] : listBoards(doc, canvas);
    const writable = doc.canWrite && !canvas.store.readonly;
    const edit = (
      board?: Board,
      file?: File,
      recovery?: Recovery,
      restoredName?: string,
    ) => {
      if (
        drawing ||
        ticket !== generation ||
        activeCanvas(ctx)?.root !== canvas.root
      ) {
        return;
      }
      if (
        !doc.canWrite ||
        canvas.store.readonly ||
        (board && locked(canvas, board.id))
      ) {
        ctx.ui.notify("This board is locked or the canvas is read-only.");
        return;
      }
      panel?.dispose();
      const name = board
        ? title(board)
        : file?.name.replace(
            /(?:\.excalidraw)?\.(?:json|png)$|\.excalidraw$/i,
            "",
          ) || `Whiteboard ${boards.length + 1}`;
      drawing = editBoard(
        ctx,
        doc,
        canvas,
        restoredName ?? name,
        () => {
          drawing = undefined;
        },
        board,
        file,
        recovery,
      );
    };
    if (target) {
      if (writable) {
        edit(target);
      }
      return;
    }
    panel?.dispose();
    panel = ctx.ui.openPanel("Excalidraw whiteboards", (el) => {
      el.classList.add("ba-boards");
      el.innerHTML = `
        <div class="ba-board-actions">
          <button class="ba-primary">New whiteboard</button>
          <button>Import drawing</button>
          <input type="file" hidden accept=".excalidraw,.json,.png">
        </div>
        <p></p>`;
      const [create, attach] = el.querySelectorAll("button");
      const input = el.querySelector("input")!;
      create.disabled = attach.disabled = !writable;
      create.onclick = () => edit();
      attach.onclick = () => input.click();
      input.onchange = () => {
        const file = input.files?.[0];
        if (file && el.isConnected) {
          edit(undefined, file);
        }
      };
      const mobile =
        ctx.env.platform === "android" || ctx.env.platform === "mobile";
      const status = el.querySelector("p")!;
      status.setAttribute("role", "status");
      status.textContent = !writable
        ? mobile
          ? "This canvas is read-only. Check Enable Edgeless Editing in Experimental features and your document permissions."
          : "This canvas is read-only."
        : boards.some(needsRepair)
          ? "For older boards, choose Repair sync on the device where you last saved the drawing."
          : boards.length
            ? mobile
              ? "Tap a board to edit it."
              : "Click a board to edit it. Shift-click to select it for resizing."
            : "No whiteboards on this canvas yet. Start drawing or import an .excalidraw file or an editable PNG.";
      const tools: Disposable[] = [];
      const repairs = new Map<string, () => Promise<boolean>>();
      const alive = () => ticket === generation && el.isConnected && !drawing;
      if (writable) {
        const draftList = document.createElement("section");
        el.append(draftList);
        void showDrafts(ctx, doc, canvas, draftList, status, edit).catch(() => {
          if (alive()) {
            status.textContent = "Local draft storage is unavailable.";
          }
        });
      }
      for (const board of boards) {
        const row = document.createElement("div");
        row.className = "ba-board-row";
        const label = document.createElement("button");
        const isLocked = locked(canvas, board.id);
        label.dir = "auto";
        label.textContent = title(board) + (isLocked ? " (locked)" : "");
        label.disabled = !writable || isLocked;
        label.onclick = () => {
          // A repair or a remote edit can replace the source while the
          // list is open. Never start a new editor with the previous PNG.
          const current = boardAt(doc, board.id);
          if (
            current &&
            canvas.store.getParent(board.id)?.id === canvas.gfx.surface?.id
          ) {
            edit(current);
          } else {
            status.textContent =
              "This board moved or was removed. Reopen Whiteboards.";
          }
        };
        const show = document.createElement("button");
        show.textContent = "Locate";
        show.setAttribute("aria-label", `Locate ${title(board)}`);
        show.onclick = () => {
          panel?.dispose();
          if (activeCanvas(ctx)?.root === canvas.root) {
            const current = boardAt(doc, board.id);
            if (current) {
              reveal(canvas, current.bounds);
            }
          }
        };
        row.append(label);
        let controls: ReturnType<typeof boardTools> | undefined;
        if (writable && needsRepair(board)) {
          const repair = document.createElement("button");
          repair.textContent = "Repair sync";
          repair.disabled = isLocked;
          const run = async () => {
            if (repair.disabled || !alive()) {
              return false;
            }
            repair.disabled = true;
            status.textContent = "Checking the original drawing…";
            try {
              const key = await repairBoard(ctx, doc, canvas, board, alive);
              repairs.delete(board.id);
              repair.remove();
              if (alive()) {
                controls?.watch(key);
              }
              status.textContent =
                "Original drawing preserved. Keep this device online while AFFiNE syncs.";
              return true;
            } catch (reason) {
              if (alive()) {
                status.textContent = String(reason).replace(/^Error: /, "");
                repair.disabled = false;
              }
              return false;
            }
          };
          repair.onclick = run;
          if (!isLocked) {
            repairs.set(board.id, run);
          }
          row.append(repair);
        }
        row.append(show);
        try {
          controls = boardTools(
            ctx,
            doc,
            board,
            row,
            status,
            edit,
            writable && !isLocked,
          );
          tools.push(controls);
        } catch (reason) {
          status.textContent = String(reason);
        }
        el.append(row);
      }
      if (repairs.size > 1) {
        const all = document.createElement("button");
        all.textContent = "Repair all";
        all.onclick = async () => {
          all.disabled = true;
          let repaired = 0;
          for (const run of [...repairs.values()]) {
            if (!alive()) {
              return;
            }
            if (await run()) {
              repaired++;
            }
          }
          all.hidden = repairs.size === 0;
          all.disabled = false;
          status.textContent = `Queued ${repaired} drawings. ${repairs.size} still need repair on the original device.`;
        };
        el.querySelector(".ba-board-actions")!.append(all);
      }
      if (writable) {
        legacyQueue(ctx, el, status, boards, edit);
      }
      return {
        dispose() {
          for (const control of tools) {
            control.dispose();
          }
          el.replaceChildren();
        },
      };
    });
  }
  function show(selected?: string) {
    void open(selected).catch((reason) => {
      if (!ctx.signal.aborted) {
        ctx.ui.notify(String(reason));
      }
    });
  }
  ctx.commands.register("excalidraw.open", () => show());
  ctx.ui.slots.register("excalidraw.sidebar", (el) => {
    const button = document.createElement("button");
    button.className = "ba-board-link";
    button.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h18v13H3zM12 17v4m-5 0h10M6 13l3-5 3 4 3-6 3 5"/></svg>Whiteboards`;
    button.onclick = () => {
      el.closest("dialog")?.close();
      show();
    };
    el.append(button);
    return { dispose: () => button.remove() };
  });

  watchClicks(ctx, show);
}
