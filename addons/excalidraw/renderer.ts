import type { Disposable, PluginContext } from "@affine-ext/api";
import {
  boardAt,
  listBoards,
  needsRepair,
  repairBoard,
  reveal,
  title,
  type Board,
} from "./canvas";
import { editBoard, editorScript, warmEditor } from "./dialog";
import { icon } from "./controls";
import { canvasActions, thumbnails } from "./launch";
import type { Recovery } from "./drafts";
import { boardTools, legacyQueue, message, showDrafts } from "./recovery";
import { registerDiagramTool } from "./ai";

export function activate(ctx: PluginContext) {
  registerDiagramTool(ctx);
  let panel: Disposable | undefined;
  let drawing: ReturnType<typeof editBoard> | undefined;
  let opening: AbortController | undefined;
  let generation = 0;
  const reset = () => {
    generation++;
    opening?.abort();
    panel?.dispose();
    drawing?.dispose();
    panel = drawing = undefined;
  };
  ctx.onDispose(reset);
  ctx.workspaces.onDidClose(reset);
  ctx.docs.onDidChangeActive(reset);

  async function openCanvas() {
    const request = new AbortController();
    opening = request;
    let progress: Disposable | undefined;
    const timer = setTimeout(() => {
      if (!request.signal.aborted) {
        progress = ctx.ui.openPanel(
          "Opening canvas…",
          (el, surface) => {
            const cancel = document.createElement("button");
            cancel.textContent = "Cancel";
            cancel.onclick = () => surface.close();
            el.append(cancel);
            return {
              dispose() {
                if (opening === request) {
                  request.abort();
                }
              },
            };
          },
          { width: 320 },
        );
      }
    }, 750);
    try {
      const canvas = await ctx.canvas.open({ signal: request.signal });
      if (!request.signal.aborted) {
        return canvas;
      }
    } catch (reason) {
      if (!request.signal.aborted) {
        throw reason;
      }
    } finally {
      if (opening === request) {
        opening = undefined;
      }
      clearTimeout(timer);
      progress?.dispose();
    }
  }

  async function open(selected?: string, createNow = false) {
    if (drawing) {
      drawing.focus();
      return;
    }
    const ticket = ++generation;
    opening?.abort();
    const current = ctx.canvas.current();
    if (!current && createNow) {
      // Decompress the approved local bundle alongside the native mode change.
      // Only a mounted editor may execute it or take focus.
      void editorScript(ctx);
    }
    const canvas = current ?? (await openCanvas());
    if (!canvas || ticket !== generation || ctx.signal.aborted) {
      return;
    }
    const doc = await ctx.docs.current();
    if (
      ticket !== generation ||
      ctx.signal.aborted ||
      !doc ||
      !canvas.active ||
      doc.id !== canvas.docId
    ) {
      return;
    }
    const target = selected && boardAt(doc, selected);
    if (selected && (!target || !canvas.contains(selected))) {
      return;
    }
    const boards = selected ? [] : listBoards(doc, canvas);
    const writable = doc.canWrite && !canvas.readonly;
    const edit = (
      board?: Board,
      file?: File,
      recovery?: Recovery,
      restoredName?: string,
    ) => {
      if (drawing || ticket !== generation || !canvas.active) {
        return;
      }
      if (
        !doc.canWrite ||
        canvas.readonly ||
        (board && canvas.locked(board.id))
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
          if (ticket === generation && canvas.active) {
            warmEditor(ctx, canvas);
          }
        },
        board,
        file,
        recovery,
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
      (el, surface) => {
        el.classList.add("ba-boards");
        const importDrawing = async () => {
          try {
            const [file] = await ctx.files.pick({
              accept: [".excalidraw", ".json", ".png"],
              signal: surface.signal,
            });
            if (file && alive()) {
              edit(undefined, file);
            }
          } catch (reason) {
            if (alive()) {
              status.textContent = `Could not import drawing: ${message(reason)}`;
            }
          }
        };
        const actions = [
          {
            label: "New whiteboard",
            disabled: !writable,
            onClick: () => edit(),
          },
          {
            label: "Import drawing",
            disabled: !writable,
            onClick: importDrawing,
          },
        ];
        const bar = ctx.ui.controls.toolbar("Whiteboards", actions);
        bar.classList.add("ba-board-actions");
        for (const [index, action] of actions.entries()) {
          const button = bar.querySelectorAll("button")[index];
          button.innerHTML = icon(index ? "upload" : "add") + action.label;
        }
        bar.firstElementChild!.classList.add("ba-primary");
        const status = document.createElement("p");
        el.append(bar, status);
        const mobile =
          ctx.env.platform === "android" || ctx.env.platform === "mobile";
        status.setAttribute("role", "status");
        status.textContent = !writable
          ? mobile
            ? "This canvas is read-only. Check Enable Edgeless Editing in Experimental features and your document permissions."
            : "This canvas is read-only."
          : boards.some(needsRepair)
            ? "For older boards, choose Repair sync on the device where you last saved the drawing."
            : boards.length
              ? mobile
                ? "Tap a preview to draw live. Edits save automatically."
                : "Click a preview to draw live. Shift-click on the canvas to resize."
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
          const isLocked = canvas.locked(board.id);
          label.dir = "auto";
          label.textContent = title(board) + (isLocked ? " (locked)" : "");
          label.className = "ba-board-name";
          previews.add(label, board);
          label.disabled = !writable || isLocked;
          label.onclick = () => {
            // A repair or a remote edit can replace the source while the
            // list is open. Never start a new editor with the previous PNG.
            const current = boardAt(doc, board.id);
            if (current && canvas.contains(board.id)) {
              edit(current);
            } else {
              status.textContent =
                "This board moved or was removed. Reopen Whiteboards.";
            }
          };
          const show = document.createElement("button");
          show.innerHTML = icon("locate");
          show.title = "Locate on canvas";
          show.setAttribute("aria-label", `Locate ${title(board)}`);
          show.onclick = () => {
            panel?.dispose();
            if (canvas.active) {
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
                  status.textContent = message(reason);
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
            status.textContent = message(reason);
          }
          el.append(row);
        }
        if (repairs.size > 1) {
          const all = document.createElement("button");
          all.textContent = "Repair all";
          all.onclick = async () => {
            all.disabled = true;
            let repaired = 0;
            const batch = Array.from(repairs.values());
            for (const run of batch) {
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
  /** A board needs a canvas. Without an open note, make one and draw there. */
  async function newNote() {
    const ws = ctx.workspaces.current;
    if (!ws) {
      return;
    }
    const id = await ctx.docs.create(ws, {
      title: "Whiteboard",
      mode: "edgeless",
    });
    if (ctx.signal.aborted || ctx.workspaces.current?.id !== ws.id) {
      return;
    }
    const arrived = ctx.canvas.onDidChange((canvas) => {
      if (canvas?.docId === id) {
        stop();
        show(undefined, true);
      }
    });
    // The user can go elsewhere before the note is there.
    const timer = setTimeout(() => arrived.dispose(), 15_000);
    const stop = () => {
      clearTimeout(timer);
      arrived.dispose();
    };
    ctx.docs.open(ws, id);
  }

  function offerNote() {
    panel?.dispose();
    panel = ctx.ui.openPanel(
      "Whiteboards",
      (el) => {
        const text = document.createElement("p");
        text.textContent =
          "Whiteboards are on the canvas of a note. Open a note to see its whiteboards, or start one in a new note.";
        el.append(text);
        if (ctx.workspaces.current?.writable) {
          const bar = ctx.ui.controls.toolbar("Whiteboards", [
            {
              label: "New note with a whiteboard",
              onClick() {
                panel?.dispose();
                newNote().catch(report);
              },
            },
          ]);
          bar.firstElementChild!.classList.add("ba-primary");
          el.append(bar);
        }
        return { dispose: () => el.replaceChildren() };
      },
      { width: 420 },
    );
  }

  const report = (reason: unknown) => {
    if (!ctx.signal.aborted) {
      ctx.ui.notify(message(reason));
    }
  };

  async function openOrOffer(selected?: string, createNow = false) {
    try {
      await open(selected, createNow);
    } catch (reason) {
      const { code } = reason as { code?: string };
      if (code !== "unavailable" || (await ctx.docs.current())) {
        throw reason;
      }
      if (createNow && ctx.workspaces.current?.writable) {
        await newNote();
      } else {
        offerNote();
      }
    }
  }

  function show(selected?: string, createNow = false) {
    openOrOffer(selected, createNow).catch(report);
  }
  const create = () => show(undefined, true);
  canvasActions(ctx, create, show, reset);
  ctx.commands.register("excalidraw.new", create);
  ctx.commands.register("excalidraw.open", () => show());
  ctx.ui.slots.register("excalidraw.sidebar", (el) => {
    const button = document.createElement("button");
    button.className = "ba-board-link";
    button.innerHTML = `${icon("board")}Whiteboards`;
    button.title = "Whiteboards (Alt+Shift+E)";
    button.onclick = () => {
      ctx.ui.dismiss(el);
      show();
    };
    const add = document.createElement("button");
    add.innerHTML = icon("add");
    add.title = "New whiteboard (Alt+Shift+W)";
    add.setAttribute("aria-label", "Create whiteboard");
    add.onclick = () => {
      ctx.ui.dismiss(el);
      create();
    };
    const row = document.createElement("div");
    row.className = "ba-board-nav";
    row.append(button, add);
    el.append(row);
    return { dispose: () => row.remove() };
  });
}
