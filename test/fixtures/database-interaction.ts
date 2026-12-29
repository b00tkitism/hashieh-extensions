import type {
  DatabaseCellTarget,
  DatabaseInteraction,
  DatabaseRowTarget,
  DatabaseViewState,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

type Location = { id: string; blockId: string };

export function databaseInteractionFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const interaction: DatabaseInteraction = ctx.databaseInteraction;
  return {
    databaseInteractionSupported: () =>
      ctx.env.supports("database-interaction") &&
      ctx.env.supports("database-grouping") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("editor.observe"),
    async newInteractionDatabase() {
      const ws = workspace();
      const id = await ctx.docs.create(ws, {
        title: "Native rows · ردیف",
        blocks: [
          { flavour: "affine:paragraph", text: "Daily tasks" },
          {
            flavour: "affine:database",
            props: {
              title: "Native interactions",
              columns: [
                { id: "points", name: "Points", type: "number" },
                {
                  id: "status",
                  name: "Status",
                  type: "select",
                  options: ["Open", "Closed", "Later"],
                },
              ],
              rows: [
                { title: "First item", points: 13, status: "Open" },
                { title: "Second item", points: 21, status: "Closed" },
                { title: "ردیف آخر", points: 34, status: "Open" },
              ],
              views: [
                { type: "table", name: "Today" },
                { type: "kanban", name: "By status", groupBy: "status" },
              ],
            },
          },
        ],
      });
      const doc = await ctx.docs.get(ws, id, { requireContent: true });
      try {
        const blockId = doc
          .blocks()
          .find((block) => block.flavour === "affine:database")?.id;
        if (!blockId) throw new Error("Missing database");
        const db = doc.database(blockId);
        const viewId = db.views()[0]?.id;
        if (!viewId) throw new Error("Missing native table");
        return { id, blockId, viewId, ids: db.rows().map((row) => row.id) };
      } finally {
        doc.dispose();
      }
    },
    readInteractionDatabase(
      { id, blockId }: Location,
      options?: { cursor?: string; limit?: number },
    ): Promise<DatabaseViewState> {
      return interaction.state(workspace(), id, blockId, options);
    },
    async groupInteractionRows({
      id,
      blockId,
      viewId,
    }: Location & { viewId: string }) {
      await ctx.docs.edit(workspace(), id, (doc) => {
        const db = doc.database(blockId);
        const change = {
          version: db.viewSettings(viewId).version,
          grouping: {
            columnId: "status",
            showEmpty: true,
            direction: "asc" as const,
          },
        };
        db.updateView(viewId, change);
      });
    },
    collapseInteractionGroup(
      id: string,
      target: Parameters<DatabaseInteraction["setGroupCollapsed"]>[2],
    ) {
      return interaction.setGroupCollapsed(workspace(), id, target);
    },
    revealInteractionCell(id: string, target: DatabaseCellTarget) {
      return interaction.revealCell(workspace(), id, target);
    },
    openInteractionRow(id: string, target: DatabaseRowTarget) {
      return interaction.openRow(workspace(), id, target);
    },
  };
}
