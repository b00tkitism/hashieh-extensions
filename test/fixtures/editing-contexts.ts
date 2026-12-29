import type {
  Disposable,
  EditingField,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function editingContextFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  let hooks: Disposable | undefined;
  let cancelled = 0;
  const checked: EditingField[] = [];
  const replaced: EditingField[] = [];
  const asked: string[] = [];
  const stop = () => {
    hooks?.dispose();
    hooks = undefined;
  };
  return {
    editingContextsSupported: () =>
      ctx.env.supports("editing-contexts") &&
      ctx.permissions.has("editor.fields") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("workspace.write"),
    async newEditingFields() {
      stop();
      checked.length = replaced.length = asked.length = cancelled = 0;
      const ws = workspace();
      const id = await ctx.docs.create(ws, {
        title: "Document",
        blocks: [
          { flavour: "affine:paragraph", text: "Outside" },
          {
            flavour: "affine:table",
            props: {
              cells: [
                ["Cell", "Spare"],
                ["A", "B"],
              ],
            },
          },
          {
            flavour: "affine:database",
            props: {
              title: "Database",
              columns: [{ id: "details", name: "Details", type: "rich-text" }],
              rows: [{ title: "Task", details: "Detail" }],
            },
          },
        ],
      });
      const blocks = await ctx.docs.readBlocks(ws, id);
      const table = blocks?.find((row) => row.flavour === "affine:table")?.id;
      const db = blocks?.find((row) => row.flavour === "affine:database")?.id;
      if (!table || !db) throw new Error("Missing editing fields");
      hooks = ctx.editor.registerEditingContext({
        id: "fields",
        targets: [
          "document-title",
          "database-title",
          "database-row-title",
          "database-text",
          "table-cell",
        ],
        validate({ field, text, offset }) {
          checked.push(field);
          if (text.slice(0, offset).endsWith("!"))
            return "بررسی <strong> " + field.target;
          return;
        },
        rule: {
          match: /->/u,
          replace(_match, field) {
            replaced.push(field);
            return "→";
          },
        },
        completion: {
          trigger: ":",
          async provide(query, { field, signal }) {
            asked.push(field.target + "/" + query);
            if (query === "slow") {
              await new Promise<void>((resolve) => {
                signal.addEventListener(
                  "abort",
                  () => {
                    cancelled++;
                    resolve();
                  },
                  { once: true },
                );
              });
              return [{ title: "Late answer" }];
            }
            return [
              { title: "واژه <b>", text: "اول" },
              { title: "Second choice", text: "Second" },
            ];
          },
        },
      });
      return { id, table, db };
    },
    editingFieldState: () => ({ checked, replaced, asked, cancelled }),
    async readEditingFields({
      id,
      db,
      table,
    }: {
      id: string;
      db: string;
      table: string;
    }) {
      const ws = workspace();
      const doc = await ctx.docs.get(ws, id, { requireContent: true });
      try {
        const dbApi = doc.database(db);
        const row = dbApi.rows()[0];
        const blocks = doc.blocks();
        return {
          title: ctx.docs.meta(ws, [id])[0]?.title,
          database: dbApi.title,
          row: row?.title,
          details: row?.cells.details,
          table: blocks.find((block) => block.id === table)?.props.cells,
          outside: blocks.find(
            (block) =>
              block.flavour === "affine:paragraph" &&
              block.text.startsWith("Outside"),
          )?.text,
        };
      } finally {
        doc.dispose();
      }
    },
    stopEditingFields: stop,
  };
}
