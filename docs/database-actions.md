# Add commands to database menus

Use `database-actions` in SDK 1.1.0 to add a command to the native table
or board in the current page editor. The user chooses a specific row or
cell. The command receives IDs and the current write state. Opening a menu
does not run extension code or send any values to a command.

## Register a command

Declare `notes.read` and `editor.observe` and check both grants. Register
the command handler before its menu entry. The command can be dynamic or
declared in the manifest. Use an ordinary command with a short plain title.
Commands with editor or document menu targets take different arguments and
cannot be used here.

```ts
import type {
  DatabaseActionTarget,
  Disposable,
  PluginContext,
} from "@hashieh-ext/api";

export function addCellInspector(
  ctx: PluginContext,
  show: (row: string, column: string) => void,
): Disposable | undefined {
  if (
    !ctx.env.supports("database-actions") ||
    !ctx.env.supports("editor-commands") ||
    !ctx.permissions.has("notes.read") ||
    !ctx.permissions.has("editor.observe")
  ) return;
  const command = ctx.plugin.id + ".inspect-cell";
  const handler = ctx.commands.add<[DatabaseActionTarget?]>({
    id: command,
    title: "Inspect cell",
    run(at) {
      if (
        at?.kind === "cell" &&
        typeof at.rowId === "string" &&
        typeof at.columnId === "string"
      ) show(at.rowId, at.columnId);
    },
  });
  try {
    const menu = ctx.ui.registerDatabaseAction({ command, target: "cell" });
    return {
      dispose() {
        menu.dispose();
        handler.dispose();
      },
    };
  } catch (error) {
    handler.dispose();
    throw error;
  }
}
```

Choose `target: "row"` for commands that operate on a row or on the
selected rows. A row command can appear in the cell menu too. The host
displays the title with the extension ID and a localized row or cell label.

## What the user selects

On desktop, right-click a cell or use the row menu. Press `/` after
selecting a table cell outside edit mode, then use the arrow keys and
Enter. A cell button opens the menu on touch screens, in read-only tables
and on board cards. The cell editor keeps its own input controls.

| Field | Meaning |
| --- | --- |
| `workspaceId`, `docId`, `blockId` | The current workspace, note and database. |
| `viewId` | The native table or board tab. |
| `rowId` | The row under the pointer or keyboard focus. This can differ from the first selected row. |
| `selectedRowIds` | The distinct rows targeted by this menu, including `rowId`. A single-cell menu includes just that row. |
| `kind` | A row or a cell. Only a cell includes `columnId`. |
| `writable` | Whether the extension, editor, note role and target allow writing when the command starts. |

The argument contains no cell contents, member data, selected text or
editor objects. Read current content through a document handle. Commands
can also be invoked outside these menus, including by another extension.
Validate arguments for every call and treat them as untrusted.

## Write and lifecycle rules

Add `write: true` to a registration that changes data. It requires
`workspace.write`. Such commands are hidden when the editor or target is
read-only, including computed cells and mobile views with native editing
turned off. A read command can receive `writable: false`. On a connected
workspace the host checks membership, note access and the current update
permission before reporting a writable target. No database menus appear
on a published page, in a preview, or outside the active database.

The write flag describes the moment of dispatch. Use `ctx.docs.edit`
for a write and verify the row and column in that transaction. For
delayed edits, use the version from `database.cellInfo` with
`database.editCell` as described in [Database cells](database-cells.md).
A command argument never grants access.

A stale menu choice is discarded if the editor, tab, selection, selected
rows or database properties changed. Open the menu again after an edit.
Disposing the registration or the command handler, losing a required
grant or stopping the extension retires the entry. Replacing a handler
under the same ID requires registering the menu entry again.

Each title can contain up to 100 UTF-16 units. Each extension may
register 16 actions across all its commands, with a host limit of 64.
A command can be registered once per target kind. A menu with more
than 256 selected rows or a view with more than 100,000 visible rows
omits extension actions.
