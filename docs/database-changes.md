# Follow database changes

Use `database-changes` in SDK 1.1.0 with `notes.read` and a live document
handle. A member with read-only access can subscribe. The extension gets
the IDs affected by a transaction and can read their current values through
the database. The event contains no cell contents, account names, editor
objects or document internals.

## Subscribe before the first read

Register outside `doc.transact` and `ctx.docs.edit`. Registration during a
write reports `invalid` because that transaction can still roll back.
Keep the handle while the view is open. Dispose both the subscription
and the handle when the view closes. On older hosts, use
`database.onDidChange` and reload the database on each notification.

```ts
import type {
  Database,
  DatabaseChange,
  Disposable,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export async function watchDatabase(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  docId: string,
  blockId: string,
  initial: (database: Database) => void,
  update: (database: Database, event: DatabaseChange) => void,
  reset: (reason: NonNullable<DatabaseChange["reload"]>) => void,
): Promise<Disposable | undefined> {
  if (
    !ctx.env.supports("database-changes") ||
    !ctx.permissions.has("notes.read")
  ) return;
  const doc = await ctx.docs.get(ws, docId, { requireContent: true });
  try {
    const database = doc.database(blockId);
    const listener = database.onDidChangeDetails(event => {
      if (event.reload) {
        doc.dispose();
        reset(event.reload);
        return;
      }
      update(database, event);
    });
    initial(database);
    return {
      dispose() {
        listener.dispose();
        doc.dispose();
      },
    };
  } catch (error) {
    doc.dispose();
    throw error;
  }
}
```

An event names `docId` and `databaseId`. `source` identifies a user edit,
an extension, Undo, Redo, a peer or an unknown source. `origin` identifies
the writing extension for a local extension transaction. `self` is true
when that extension is yours. One transaction can touch many fields.
Several transactions can result from a single interaction.

## Decide what to refresh

`rows`, `columns` and `views` each have lists of `added`, `removed` and
`changed` IDs. A true `order` flag means to read the current order,
including after insertions and deletions. The event arrays carry no
ordering guarantee.

| Signal | Refresh |
| --- | --- |
| `title` | Read `database.title` again. |
| `rows` | Remove deleted IDs and read new or changed rows with `row(id)`. A changed row can have metadata changes or a replacement set of cells. Read `rows()` for the manual order when `rows.order` is true. |
| `cells` | Each `rowId` and `columnId` pair identifies a direct edit. Text formatting and the title cell count. Computed fields include `type`, `created-time` and `created-by`. Use `cellInfo` when the host supports `database-cells`. |
| `schema` and `columns` | Read `columns()`. Invalidate values in each changed or added column, including those affected by options or a type conversion. Drop deleted columns. |
| `views` and `viewSettings` | Read `views()` for the current tabs. For each changed view, `settings` names the affected categories. On hosts with `saved-database-views` use `viewSettings(id)` for supported settings and a fresh edit version. |

Whole row or column changes can affect more cells than the direct
`cells` list. A saved view can filter, group or sort affected rows.
Reevaluate the visible result after a relevant cell or settings change,
even when the manual order stays the same. A change to `other` covers a
replaced view or settings without a specific category. A previous edit
version can expire as related settings change.

## When to reload

A non-null `reload` ends the subscription. Ignore the incremental lists
in that final event and discard the cached state. With `removed`, stop
showing the database. With `replaced`, reopen the block and confirm it is
still a database. With `unknown`, the host could not identify an exact
change, for example after wholesale cell replacement. With `limit`, a
single event exceeded the detail budget. Reload the current state and
subscribe again if the database is still available.

Each detailed event supports up to 512 directly changed cells and up to
512 IDs in each change list. A listener indexes up to 65,536 row IDs,
1,024 stored columns and 256 saved views. Ordinary cell edits avoid
loading other rows. If registration reports `limit` or `unavailable`,
use the existing database listener on an accessible live document.
Published pages and temporary view previews cannot start this subscription.

Notifications follow changes on this device, including offline edits and
later synchronization. They do not form a replay log. Concurrent edits can
supersede each other before the next read. Always read current values,
including after Undo, Redo or reconnection. Closing the document, switching
accounts or workspaces, losing access or disabling the extension ends
delivery. Clear cached data on access loss. After permissions return or the
extension is reinstalled, open a fresh handle and rebuild the initial state.
