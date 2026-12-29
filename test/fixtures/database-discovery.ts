import type {
  DatabaseDiscovery,
  DatabaseFilterGroup,
  DiscoveredSchema,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

type Location = { docId: string; blockId: string };

export function databaseDiscoveryFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const discovery: DatabaseDiscovery = ctx.databaseDiscovery;
  return {
    databaseDiscoverySupported: () =>
      ctx.env.supports("database-discovery") &&
      ctx.permissions.has("notes.read"),
    async newDiscoveryDatabase() {
      const ws = workspace();
      const docId = await ctx.docs.create(ws, {
        title: "Indexed databases · کارها",
        blocks: [
          { flavour: "affine:paragraph", text: "A note with two databases" },
          {
            flavour: "affine:database",
            props: {
              title: "Work queue",
              columns: [
                { id: "details", name: "Details", type: "rich-text" },
                {
                  id: "status",
                  name: "Status",
                  type: "select",
                  options: ["Open", "Done"],
                },
                { id: "points", name: "Points", type: "number" },
              ],
              rows: [
                {
                  title: "Plan",
                  details: "امروز 🌱",
                  status: "Open",
                  points: 13,
                },
                {
                  title: "Build",
                  details: "Tomorrow",
                  status: "Done",
                  points: 21,
                },
                {
                  title: "بازبینی",
                  details: "امروز",
                  status: "Open",
                  points: 34,
                },
              ],
              views: [
                { type: "table", name: "Today" },
                { type: "kanban", name: "By status", groupBy: "status" },
              ],
            },
          },
          {
            flavour: "affine:database",
            props: {
              title: "Notes for tomorrow",
              columns: [{ id: "ready", name: "Ready", type: "checkbox" }],
              rows: [{ title: "Backup", ready: false }],
            },
          },
        ],
      });
      const doc = await ctx.docs.get(ws, docId, { requireContent: true });
      try {
        const databases = doc
          .blocks()
          .filter((block) => block.flavour === "affine:database")
          .map((block) => doc.database(block.id));
        const first = databases.find((db) => db.title === "Work queue");
        if (!first || databases.length !== 2)
          throw new Error("Missing database");
        return {
          docId,
          blockId: first.id,
          ids: databases.map((db) => db.id),
          rows: first.rows().map((row) => row.id),
        };
      } finally {
        doc.dispose();
      }
    },
    findDatabases(docId: string, cursor?: string, limit = 1) {
      return discovery.find(workspace(), { docId, cursor, limit });
    },
    readDiscoverySchema({
      docId,
      blockId,
    }: Location): Promise<DiscoveredSchema> {
      return discovery.schema(workspace(), docId, blockId);
    },
    matchDiscoveryRows(
      { docId, blockId }: Location,
      option: string,
      cursor?: string,
    ) {
      const filter: DatabaseFilterGroup = {
        mode: "all",
        conditions: [
          { columnId: "status", operator: "oneOf", value: [option] },
          { columnId: "points", operator: "greaterThan", value: 10 },
          { columnId: "details", operator: "contains", value: "امروز" },
        ],
      };
      return discovery.queryRows(workspace(), docId, blockId, {
        filter,
        columnIds: ["title", "points", "details", "status"],
        limit: 1,
        cursor,
      });
    },
    async updateDiscoveryDatabase({
      docId,
      blockId,
      rowId,
    }: Location & { rowId: string }) {
      await ctx.docs.edit(workspace(), docId, (doc) => {
        const db = doc.database(blockId);
        db.setTitle("Updated queue · امروز");
        db.setCell(rowId, "points", 5);
      });
    },
  };
}
