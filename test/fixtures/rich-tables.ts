import type {
  PluginContext,
  TableAddress,
  TableCell,
  TableChange,
  TablePage,
  WorkspaceInfo,
} from "@hashieh-ext/api";

/** A separate consumer. Only the test driver inspects the rendered UI. */
export function richTableFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  return {
    tablesSupported: () =>
      ctx.env.supports("rich-tables") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("workspace.write"),
    async newRichTable() {
      const ws = workspace();
      const id = await ctx.docs.create(ws, {
        title: "آزمایش جدول",
        blocks: [
          { flavour: "affine:paragraph", text: "Cells" },
          {
            flavour: "affine:table",
            props: {
              cells: [
                ["متن 🌱 sample", "قیمت"],
                ["Second row", "نشانی"],
              ],
            },
          },
        ],
      });
      const block = (await ctx.docs.readBlocks(ws, id))?.find(
        (row) => row.flavour === "affine:table",
      );
      if (!block) throw new Error("Missing table");
      const other = await ctx.docs.create(ws, {
        title: "Another page",
        blocks: [{ flavour: "affine:paragraph", text: "Outside the table" }],
      });
      return { id, blockId: block.id, other };
    },
    tableRows: (
      id: string,
      blockId: string,
      cursor?: string,
    ): Promise<TablePage<"rows">> =>
      ctx.tables.page(workspace(), id, {
        blockId,
        axis: "rows",
        limit: 1,
        cursor,
      }),
    tableColumns: (
      id: string,
      blockId: string,
    ): Promise<TablePage<"columns">> =>
      ctx.tables.page(workspace(), id, { blockId, axis: "columns" }),
    tableCell: (id: string, address: TableAddress): Promise<TableCell> =>
      ctx.tables.cell(workspace(), id, address),
    changeTable: (id: string, change: TableChange) =>
      ctx.tables.update(workspace(), id, change),
  };
}
