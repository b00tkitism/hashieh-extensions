import type {
  CanvasBounds,
  CanvasEmbed,
  CanvasEmbedState,
  NativeEmbedRef,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function canvasElementsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const box: CanvasBounds = [1010, 350, 330, 160];
  return {
    nativeCanvasElementsSupported: () =>
      ctx.env.supports("native-canvas-elements") &&
      ctx.permissions.has("storage") &&
      ctx.permissions.has("embeds.external") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("workspace.write"),
    async newCanvasElements() {
      const ws = workspace();
      const target = await ctx.docs.create(ws, {
        title: "برگهٔ مقصد بوم",
        blocks: [{ flavour: "affine:paragraph", text: "Target text" }],
      });
      const other = await ctx.docs.create(ws, {
        title: "Second canvas target",
        blocks: [{ flavour: "affine:paragraph", text: "Another page" }],
      });
      const id = await ctx.docs.create(ws, {
        title: "بوم نمونه",
        mode: "edgeless",
      });
      const file = await ctx.storage.blobs.put(
        new Blob(["hello"], { type: "text/plain" }),
      );
      let pen = "",
        field = "",
        math = "",
        attachment = "";
      await ctx.docs.edit(ws, id, (doc) => {
        const board = doc.canvas;
        pen = board.insertElement(doc, {
          kind: "highlighter",
          points: [
            [685, 450, 0.2],
            [775, 463, 0.6],
            [890, 455, 0.9],
          ],
          style: { stroke: "#ffb400", strokeWidth: 16 },
        });
        field = board.insertElement(doc, {
          kind: "edgeless-text",
          bounds: [690, 350, 250, 86],
          wrap: true,
          text: "نوشته روی بوم\nText box",
          style: { color: "#17374c", textAlign: "right" },
        });
        math = board.insertElement(doc, {
          kind: "edgeless-text",
          bounds: [690, 535, 210, 75],
          latex: "x^2 + y^2",
        });
        attachment = board.insertElement(doc, {
          kind: "attachment",
          sourceId: file,
          name: "نمونه.txt",
          bounds: [1010, 545, 330, 85],
        });
      });
      return { id, target, other, pen, field, math, attachment, box };
    },
    insertCanvasCard: (id: string, block: CanvasEmbed) =>
      ctx.nativeEmbeds.requestCanvasInsert(workspace(), id, {
        bounds: box,
        block,
      }),
    getCanvasCard: (id: string, blockId: string): Promise<CanvasEmbedState> =>
      ctx.nativeEmbeds.getCanvas(workspace(), id, blockId),
    updateCanvasCard: (id: string, ref: NativeEmbedRef, block: CanvasEmbed) =>
      ctx.nativeEmbeds.requestCanvasUpdate(workspace(), id, {
        blockId: ref.blockId,
        version: ref.version,
        block,
      }),
    async readCanvasElements(id: string) {
      const doc = await ctx.docs.get(workspace(), id, { requireContent: true });
      try {
        const board = doc.canvas;
        const rows = board.query({
          kinds: ["embed", "attachment", "edgeless-text", "highlighter"],
          limit: 16,
        });
        return rows.map(({ id, element }) => ({
          id,
          element,
          ...(element.kind === "edgeless-text" && {
            content: element.children?.map((child) => {
              const block = doc.block(child);
              return block?.flavour === "affine:latex"
                ? block.props.latex
                : block?.text;
            }),
          }),
        }));
      } finally {
        doc.dispose();
      }
    },
    openCanvasElements: (id: string) =>
      ctx.docs.open(workspace(), id, { mode: "edgeless" }),
    mountedCanvasElements(id: string) {
      const board = ctx.canvas.current();
      if (board?.docId !== id) return;
      board.setViewport([1010, 495], 0.55);
      return {
        readonly: board.readonly,
        reason: board.readonlyReason,
        ink: board.elements("highlighter"),
        cards: board.elements("embed"),
        fields: board.elements("edgeless-text"),
        files: board.elements("attachment"),
      };
    },
    async changeCanvasElements(id: string, pen: string, field: string) {
      const board = ctx.canvas.current();
      if (!board || board.docId !== id)
        throw new Error("Missing mounted canvas");
      const previous = board.element(pen);
      const box = board.element(field);
      const child =
        box?.kind === "edgeless-text" ? box.children?.[1] : undefined;
      if (previous?.kind !== "highlighter" || !child)
        throw new Error("Missing native elements");
      await ctx.docs.edit(workspace(), id, (doc) => {
        board.updateElement(
          doc,
          pen,
          { kind: "highlighter", style: { stroke: "#00aa88" } },
          previous,
        );
        doc.setText(child, "Revised box");
      });
    },
  };
}
