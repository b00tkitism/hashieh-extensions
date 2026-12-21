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
import { editBoard, warmEditor } from "./dialog";
import { icon } from "./controls";
import { canvasActions, thumbnails, toCanvas } from "./launch";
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

  async function open(selected?: string, createNow = false) {
    if (drawing) {
      drawing.focus();
      return;
    }
    const ticket = ++generation;
    const canvas =
      activeCanvas(ctx) ??
      (await toCanvas(ctx, () => ticket === generation && !ctx.signal.aborted));
    if (ticket !== generation || ctx.signal.aborted) {
      return;
    }
    if (!canvas) {
      ctx.ui.notify(
        "Switch this document to Edgeless to open its whiteboards.",
      );
      return;
    }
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
      live = false,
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
          if (
            ticket === generation &&
            activeCanvas(ctx)?.root === canvas.root
          ) {
            warmEditor(ctx, canvas);
          }
        },
        board,
        file,
        recovery,
        live,
      );
    };
    if (createNow && writable) {
      edit();
      return;
    }
    if (target) {
      if (writable) {
        edit(target);
      }
      return;
    }
    panel?.dispose();
    if (writable) {
      warmEditor(ctx, canvas);
    }
    panel = ctx.ui.openPanel(
      "Whiteboards",
      (el) => {
        el.classList.add("ba-boards");
        el.innerHTML = `
        <div class="ba-board-actions">
          <button class="ba-primary">${icon("add")}New whiteboard</button>
          <button>${icon("upload")}Import drawing</button>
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
                ? "Tap a preview to edit it."
                : "Click a preview to edit. Shift-click on the canvas to resize."
              : "Start a board on this canvas or import an editable PNG or .excalidraw file.";
        const previews = thumbnails(ctx, el);
        const tools: Disposable[] = [previews];
        const repairs = new Map<string, () => Promise<boolean>>();
        const alive = () => ticket === generation && el.isConnected && !drawing;
        if (writable) {
          const draftList = document.createElement("section");
          el.append(draftList);
          void showDrafts(ctx, doc, canvas, draftList, status, edit).catch(
            () => {
              if (alive()) {
                status.textContent = "Local draft storage is unavailable.";
              }
            },
          );
        }
        for (const board of boards) {
          const row = document.createElement("div");
          row.className = "ba-board-row";
          const label = document.createElement("button");
          const isLocked = locked(canvas, board.id);
          label.dir = "auto";
          label.textContent = title(board) + (isLocked ? " (locked)" : "");
          label.className = "ba-board-name";
          previews.add(label, board);
          label.disabled = !writable || isLocked;
          const reopen = (live: boolean) => {
            // A repair or a remote edit can replace the source while the
            // list is open. Never start a new editor with the previous PNG.
            const current = boardAt(doc, board.id);
            if (
              current &&
              canvas.store.getParent(board.id)?.id === canvas.gfx.surface?.id
            ) {
              edit(current, undefined, undefined, undefined, live);
            } else {
              status.textContent =
                "This board moved or was removed. Reopen Whiteboards.";
            }
          };
          label.onclick = () => reopen(false);
          const show = document.createElement("button");
          show.innerHTML = icon("locate");
          show.title = "Locate on canvas";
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
          if (writable && !isLocked && !needsRepair(board)) {
            const join = document.createElement("button");
            join.className = "ba-join";
            join.innerHTML = `${icon("people")}Join live`;
            join.setAttribute("aria-label", `Join live · ${title(board)}`);
            join.onclick = () => reopen(true);
            row.append(join);
          }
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
      },
      { width: 540 },
    );
  }
  function show(selected?: string, createNow = false) {
    void open(selected, createNow).catch((reason) => {
      if (!ctx.signal.aborted) {
        ctx.ui.notify(String(reason));
      }
    });
  }
  const create = () => show(undefined, true);
  canvasActions(ctx, create, () => show(), reset);
  ctx.commands.register("excalidraw.new", create);
  ctx.commands.register("excalidraw.open", () => show());
  ctx.ui.slots.register("excalidraw.sidebar", (el) => {
    const button = document.createElement("button");
    button.className = "ba-board-link";
    button.innerHTML = `${icon("board")}Whiteboards`;
    button.title = "Whiteboards (Alt+Shift+E)";
    button.onclick = () => {
      el.closest("dialog")?.close();
      show();
    };
    const add = document.createElement("button");
    add.innerHTML = icon("add");
    add.title = "New whiteboard (Alt+Shift+W)";
    add.setAttribute("aria-label", "Create whiteboard");
    add.onclick = () => {
      el.closest("dialog")?.close();
      create();
    };
    const row = document.createElement("div");
    row.className = "ba-board-nav";
    row.append(button, add);
    el.append(row);
    return { dispose: () => row.remove() };
  });

  watchClicks(ctx, show);
}
