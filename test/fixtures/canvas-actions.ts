import type {
  Canvas,
  CanvasPresentation,
  CanvasToolUpdate,
  Disposable,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function canvasActionsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  let board: Canvas | undefined;
  let show: CanvasPresentation | undefined;
  const changes: CanvasToolUpdate[] = [];
  const calls: { action: string; docId: string; ids: string[]; type?: string; header?: number[]; size?: number }[] = [];
  const active: Disposable[] = [];
  function stop() {
    show?.dispose();
    show = undefined;
    while (active.length) active.pop()?.dispose();
    board = undefined;
  }
  ctx.subscriptions.push({ dispose: stop });
  return {
    boardSupported: () =>
      ctx.env.supports("canvas-actions") &&
      ctx.permissions.has("canvas.export") &&
      ctx.permissions.has("editor.observe") &&
      ctx.permissions.has("notes.read"),
    async newBoardActions() {
      stop();
      changes.length = calls.length = 0;
      const ws = workspace();
      const id = await ctx.docs.create(ws, { title: "شکل‌ها", mode: "edgeless" });
      let box = "";
      const frames: string[] = [];
      await ctx.docs.edit(ws, id, doc => {
        for (const x of [100, 670]) {
          frames.push(doc.canvas.insertElement(doc, {
            kind: "frame", title: x === 100 ? "اول" : "دوم", bounds: [x, 340, 300, 240],
          }));
        }
        box = doc.canvas.insertElement(doc, {
          kind: "shape", shape: "rect", text: "سلام", bounds: [175, 420, 150, 80], filled: true,
        });
      });
      return { id, box, frames };
    },
    openBoardActions: (id: string) => ctx.docs.open(workspace(), id, { mode: "edgeless" }),
    boardMounted(id: string, key: string) {
      const current = ctx.canvas.current();
      return current?.docId === id && !!current.element(key);
    },
    async setBoardActions() {
      stop();
      board = ctx.canvas.current();
      if (!board) throw new Error("Missing mounted canvas");
      const initial = await board.toolState();
      board.setViewport([250, 460], 0.6);
      active.push(board.watchTools(update => changes.push(update)));
      active.push(board.registerAction({
        placement: "selection", title: "بررسی شکل", id: "shape", kinds: ["shape"], write: false,
        run({ ids, docId }) { calls.push({ action: "shape", ids, docId }); },
      }));
      active.push(board.registerAction({
        placement: "frame", title: "بررسی قاب", id: "frame",
        run({ ids, docId }) { calls.push({ action: "frame", ids, docId }); },
      }));
      active.push(board.registerAction({
        placement: "export", title: "تصویر انتخاب", id: "image", format: "png",
        async run({ ids, docId, file }) {
          const header = [...new Uint8Array(await file.slice(0, 8).arrayBuffer())];
          calls.push({ action: "image", ids, docId, header, type: file.type, size: file.size });
        },
      }));
      return initial;
    },
    selectBoardItem(id: string) {
      if (!board) throw new Error("Missing mounted canvas");
      board.setViewport([250, 460], 0.6);
      board.select([id]);
    },
    boardActionEvents: () => ({ changes, calls }),
    getBoardState: () => board?.toolState(),
    async presentBoard(frames: string[]) {
      if (!board) throw new Error("Missing mounted canvas");
      board.select([]);
      show = await board.present({ frames, start: frames[0] });
      return show.current;
    },
    stepBoard: () => show?.next(),
    endBoard: () => show?.dispose(),
    stopBoardActions: stop,
  };
}
