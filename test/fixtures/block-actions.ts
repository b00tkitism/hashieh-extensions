import type {
  BlockActionRequest,
  BlockActionResult,
  BlockActionState,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function blockActionsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  return {
    actionsSupported: () =>
      ctx.env.supports("native-block-actions") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("workspace.write"),
    async newActionPage() {
      const ws = workspace();
      const id = await ctx.docs.create(ws, {
        title: "یادداشت مبدا",
        blocks: [
          { flavour: "affine:paragraph", text: "First 🌱" },
          { flavour: "affine:paragraph", text: "فرزند" },
          { flavour: "affine:paragraph", text: "Last" },
        ],
      });
      const target = await ctx.docs.create(ws, {
        title: "Destination",
        blocks: [{ flavour: "affine:paragraph", text: "Outside" }],
      });
      const rows = await ctx.docs.readBlocks(ws, id);
      const find = (value: string) => {
        const block = rows?.find((row) => row.text === value);
        if (!block) throw new Error("Missing test block");
        return block.id;
      };
      return {
        id,
        target,
        first: find("First 🌱"),
        child: find("فرزند"),
        end: find("Last"),
      };
    },
    prepareAction(id: string, first: string, child: string) {
      return ctx.docs.edit(workspace(), id, (doc) => {
        doc.formatText(first, 0, 5, { bold: true });
        doc.records(child).set("saved", "محتوا");
      });
    },
    actionRange(doc: string, id: string) {
      ctx.selection.set({
        workspace: workspace().id,
        doc,
        id,
        offset: 1,
        length: 3,
      });
    },
    actionState: (id: string, blockId: string): Promise<BlockActionState> =>
      ctx.blockActions.get(workspace(), id, blockId),
    requestAction: (
      id: string,
      input: BlockActionRequest,
    ): Promise<BlockActionResult> =>
      ctx.blockActions.request(workspace(), id, input),
    actionBlocks: (id: string) =>
      ctx.docs.readBlocks(workspace(), id, undefined, {
        textRuns: true,
        records: true,
      }),
  };
}
