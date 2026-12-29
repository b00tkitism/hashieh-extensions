import type {
  DatabaseCellEdit,
  DatabaseCellInfo,
  DatabaseCells,
  DatabaseSystemFields,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

type Location = { id: string; blockId: string; rowId: string };

export function databaseCellsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  return {
    databaseCellsSupported: () =>
      ctx.env.supports("database-cells") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("workspace.write"),
    async newCellDatabase() {
      const ws = workspace();
      const id = await ctx.docs.create(ws, {
        title: "Cell fidelity · خانه",
        blocks: [
          { flavour: "affine:paragraph", text: "Tasks today" },
          {
            flavour: "affine:database",
            props: {
              title: "Tasks",
              columns: [
                { id: "details", name: "Details", type: "rich-text" },
                { id: "site", name: "Website", type: "link" },
                { id: "points", name: "Points", type: "number" },
                { id: "added", name: "Created", type: "created-time" },
              ],
              rows: [{ title: "Daily", details: "متن 🌱 sample", points: 13 }],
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
        const rowId = doc.database(blockId).rows()[0]?.id;
        if (!rowId) throw new Error("Missing row");
        const other = await ctx.docs.create(ws, {
          title: "Other page",
          blocks: [
            { flavour: "affine:paragraph", text: "Outside the database" },
          ],
        });
        return { id, blockId, rowId, other };
      } finally {
        doc.dispose();
      }
    },
    async readDatabaseCells({ id, blockId, rowId }: Location) {
      const doc = await ctx.docs.get(workspace(), id, { requireContent: true });
      try {
        const db: DatabaseCells = doc.database(blockId);
        const info = (column: string): DatabaseCellInfo =>
          db.cellInfo(rowId, column);
        const fields: DatabaseSystemFields = db.systemFields(rowId);
        return {
          fields,
          title: info("title"),
          details: info("details"),
          site: info("site"),
          points: info("points"),
          added: info("added"),
          author: info("created-by"),
          type: info("type"),
        };
      } finally {
        doc.dispose();
      }
    },
    async applyDatabaseCells(
      { id, blockId }: Location,
      edits: DatabaseCellEdit[],
    ) {
      await ctx.docs.edit(workspace(), id, (doc) => {
        const db: DatabaseCells = doc.database(blockId);
        for (const edit of edits) db.editCell(edit);
      });
      return "updated";
    },
  };
}
