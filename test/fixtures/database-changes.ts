import type {
  DatabaseChange,
  DatabaseChanges,
  DatabaseChangeSet,
  DatabaseViewSetting,
  Disposable,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

interface Target {
  id: string;
  block: string;
  row: string;
  tab: string;
  aside: string;
}

export function databaseChangesFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const events: DatabaseChange[] = [];
  const active: Disposable[] = [];
  const stop = () => {
    while (active.length) active.pop()?.dispose();
  };
  ctx.subscriptions.push({ dispose: stop });
  return {
    databaseChangesSupported: () =>
      ctx.env.supports("database-changes") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("workspace.write"),
    async newChangesDatabase(): Promise<Target> {
      stop();
      events.length = 0;
      const ws = workspace();
      const id = await ctx.docs.create(ws, {
        title: "Database events · رویداد",
        blocks: [
          {
            flavour: "affine:database",
            props: {
              title: "Work",
              columns: [
                { id: "done", name: "Done", type: "checkbox" },
                { id: "score", name: "Score", type: "number" },
              ],
              rows: [
                { title: "Alpha", done: false, score: 1 },
                { title: "Beta", score: 2 },
              ],
            },
          },
          { flavour: "affine:database", props: { title: "Separate database" } },
        ],
      });
      const doc = await ctx.docs.get(ws, id, { requireContent: true });
      try {
        const databases = doc
          .blocks()
          .filter((block) => block.flavour === "affine:database")
          .map((block) => doc.database(block.id));
        const first = databases.find((db) => db.title === "Work");
        const other = databases.find((db) => db.title === "Separate database");
        const row = first?.rows().find((item) => item.title === "Alpha")?.id;
        const tab = first?.views()[0]?.id;
        if (!first || !other || !row || !tab)
          throw new Error("Missing changes database");
        return { id, block: first.id, row, tab, aside: other.id };
      } finally {
        doc.dispose();
      }
    },
    async watchDatabaseChanges({ id, block }: Target) {
      stop();
      const doc = await ctx.docs.get(workspace(), id, { requireContent: true });
      active.push(doc);
      try {
        const observed: DatabaseChanges = doc.database(block);
        active.push(
          observed.onDidChangeDetails((event: DatabaseChange) => {
            const rows: DatabaseChangeSet = event.rows;
            const viewSettings = event.viewSettings.map(
              ({ viewId, settings }) => {
                const fields: DatabaseViewSetting[] = settings;
                return { viewId, settings: fields };
              },
            );
            events.push({ ...event, rows, viewSettings });
          }),
        );
      } catch (error) {
        stop();
        throw error;
      }
    },
    async mutateChangesDatabase(
      { id, block, row, tab, aside }: Target,
      action: "elsewhere" | "check" | "batch" | "schema" | "view" | "more",
    ) {
      await ctx.docs.edit(workspace(), id, (doc) => {
        const db = doc.database(block);
        if (action === "elsewhere") doc.database(aside).setTitle("Unrelated");
        if (action === "check") db.setCell(row, "done", true);
        if (action === "batch") {
          db.setTitle("کارها");
          db.setCell(row, "title", "الف");
          db.setCell(row, "score", 7);
        }
        if (action === "schema") {
          db.addColumn({ id: "priority", name: "Priority", type: "number" });
          db.insertRow({ title: "تازه", priority: 3 }, row);
        }
        if (action === "view") {
          db.updateView(tab, {
            version: db.viewSettings(tab).version,
            name: "جدید",
            sort: [{ columnId: "score", direction: "desc" }],
          });
        }
        if (action === "more") db.setCell(row, "score", 8);
      });
    },
    takeDatabaseChanges: () => events.splice(0),
    stopDatabaseChanges: stop,
  };
}
