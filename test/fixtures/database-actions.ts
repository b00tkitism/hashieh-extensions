import type {
  DatabaseAction,
  DatabaseActions,
  DatabaseActionTarget,
  Disposable,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

interface Address {
  workspaceId: string;
  docId: string;
  blockId: string;
  rowId: string;
  viewId: string;
  board: string;
}

export function databaseActionsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const handles: Disposable[] = [];
  const selected: DatabaseActionTarget[] = [];
  const close = () => {
    while (handles.length) handles.pop()?.dispose();
  };
  ctx.subscriptions.push({ dispose: close });
  return {
    databaseActionsSupported: () =>
      ctx.env.supports("database-actions") &&
      ctx.permissions.has("editor.observe") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("workspace.write"),
    async newActionDatabase(): Promise<Address> {
      close();
      selected.length = 0;
      const ws = workspace();
      const docId = await ctx.docs.create(ws, {
        title: "Database menus · فهرست",
        blocks: [
          {
            flavour: "affine:database",
            props: {
              title: "Targets",
              columns: [
                { id: "انجام", name: "Done", type: "checkbox" },
                { id: "score", name: "Score", type: "number" },
                {
                  id: "stage",
                  name: "Stage",
                  type: "select",
                  options: ["Open", "Closed"],
                },
              ],
              views: [
                { type: "table", name: "Table actions" },
                { type: "kanban", name: "Board actions", groupBy: "Stage" },
              ],
              rows: [
                { title: "Alpha", انجام: false, score: 10, stage: "Open" },
                { title: "Second", score: 20, stage: "Closed" },
              ],
            },
          },
        ],
      });
      const doc = await ctx.docs.get(ws, docId, { requireContent: true });
      try {
        const blockId = doc
          .blocks()
          .find((block) => block.flavour === "affine:database")?.id;
        if (!blockId) throw new Error("Missing database");
        const database = doc.database(blockId);
        const rowId = database.rows().find((row) => row.title === "Alpha")?.id;
        const [table, board] = database.views();
        if (!rowId || !table || !board)
          throw new Error("Missing action targets");
        return {
          workspaceId: ws.id,
          docId,
          blockId,
          rowId,
          viewId: table.id,
          board: board.id,
        };
      } finally {
        doc.dispose();
      }
    },
    showDatabaseActions(at: Address) {
      close();
      const menus: DatabaseActions = ctx.ui;
      const register = (title: string, action: DatabaseAction) => {
        handles.push(
          ctx.commands.add<[DatabaseActionTarget]>({
            id: action.command,
            title,
            async run(target: DatabaseActionTarget) {
              if (
                !target ||
                target.kind !== action.target ||
                target.workspaceId !== at.workspaceId ||
                target.docId !== at.docId ||
                target.blockId !== at.blockId ||
                target.rowId !== at.rowId ||
                (target.viewId !== at.viewId && target.viewId !== at.board) ||
                !target.selectedRowIds.includes(target.rowId)
              )
                throw new Error("Wrong menu target");
              if (action.write) {
                if (
                  !target.writable ||
                  target.kind !== "cell" ||
                  target.columnId !== "انجام"
                )
                  throw new Error("Wrong write target");
                const column = target.columnId;
                await ctx.docs.edit(workspace(), target.docId, (doc) => {
                  doc
                    .database(target.blockId)
                    .setCell(target.rowId, column, true);
                });
              }
              selected.push(target);
            },
          }),
        );
        handles.push(menus.registerDatabaseAction(action));
      };
      register("Inspect row", {
        command: ctx.plugin.id + ".inspect-row",
        target: "row",
      });
      register("Inspect cell · سلول", {
        command: ctx.plugin.id + ".inspect-cell",
        target: "cell",
      });
      register("Finish item", {
        command: ctx.plugin.id + ".finish",
        target: "cell",
        write: true,
      });
    },
    selectedDatabaseTargets: () => selected.slice(),
    stopDatabaseActions: close,
  };
}
