# Find databases across notes

Use `ctx.databaseDiscovery` in SDK 1.1.0. Declare `notes.read` and check `ctx.env.supports("database-discovery")`. These methods read native AFFiNE databases without opening an editor, switching pages or changing documents. On an older host, let the user open a known note and select a database through the document handle.

## Query a database from search results

`find(ws, options)` asks the workspace's local block index for database addresses. The host checks access and reads the current database title from the note. Pass an optional `docId` to narrow the search. Choose a `limit` from 1 to 16, default 8. Use the returned `cursor` to continue with the same workspace and scope. No total count is exposed.

Use `schema` on the item the user chooses. This example projects open jobs and uses an option ID discovered from the current schema. Supply the translated option name or a label chosen by the user.

```ts
import type {
  DiscoveredDatabase,
  DiscoveredRow,
  PluginContext,
} from "@hashieh-ext/api";

export async function* openJobs(
  ctx: PluginContext,
  workspaceId: string,
  database: DiscoveredDatabase,
  statusId: string,
  optionName: string,
  signal: AbortSignal,
): AsyncGenerator<DiscoveredRow[]> {
  const ws = ctx.workspaces.current;
  if (!ws || ws.id !== workspaceId || ws.shared ||
      !ctx.env.supports("database-discovery") ||
      !ctx.permissions.has("notes.read")) return;

  const api = ctx.databaseDiscovery;
  const { docId, blockId } = database;
  const schema = await api.schema(ws, docId, blockId, { signal });
  const status = schema.columns.find(field =>
    field.id === statusId && field.type === "select" &&
    field.projection === "value"
  );
  const option = status?.options?.find(item => item.name === optionName);
  if (!option) return;

  let cursor: string | undefined;
  do {
    const page = await api.queryRows(ws, docId, blockId, {
      columnIds: ["title", statusId],
      filter: {
        mode: "all",
        conditions: [
          { columnId: statusId, operator: "oneOf", value: [option.id] },
        ],
      },
      limit: 25, cursor, signal,
    });
    if (page.items.length) yield page.items;
    cursor = page.cursor;
  } while (cursor);
}
```

Keep the workspace paired with the user's search results. Discard open results on workspace or account changes. Provide a Cancel control that aborts the current signal. A screen reader can announce the number of items on each page. Leave filtering and paging controls reachable from the keyboard and touch.

## Interpret fields and matches

`schema` returns column IDs, names, types, option IDs and labels, plus the saved view descriptors. It omits arbitrary property configuration. `queryRows` uses stored row order independently of the on-screen tab. To read the visible order instead, use [native database interaction](database-interaction.md).

| Projection | Result |
| --- | --- |
| `value` | Text, links, numbers, progress, timestamps, checkboxes and select or multi-select option IDs. Timestamps are milliseconds since the Unix epoch. Format them in the user's locale. |
| `text` | Title or rich text in plain form. Native reference and mention placeholders stay in place. The query never resolves other people's names or linked titles. Use [cellInfo](database-cells.md) for runs and protected offsets. |
| `unsupported` | No values or filters for this field. Includes author IDs, image sources, extension fields and unknown types. Use the relevant native controls or a separately authorized field reader. |

Use [public database filters](database-settings.md) with `all` or `any` groups. An empty root includes every row. Text operators compare case-insensitively against the returned plain text. Select conditions require current option IDs. Relative dates use the local calendar day. When no columns are specified, only `title` is returned. Choose up to 32 distinct column IDs and a page size from 1 to 100, default 50. A sparse filter can produce an empty page with a cursor. Continue until the cursor disappears.

## Access, freshness and limits

Local workspaces can use local data offline. Cloud reads require a connection to recheck the account, workspace rights and access to each note. Reconnect on `offline`. The host rejects a denied direct read and omits inaccessible databases from discovery. It does not expose a cursor into hidden notes. Documenting a database address in a plugin never grants access to it.

The index may lag after synchronization or pause in battery-saving mode. A false `complete` indicates partial coverage. Retry after indexing or downloading the missing note. A true value reflects the indexer's current readiness. Newly saved edits can still take time to appear. `schema` and `queryRows` can still address a known database when the index is unavailable.

Each discovery request examines at most 4,096 index candidates and checks at most 64 candidate blocks for live verification. A row page examines at most 1,024 occurrences and may stop earlier to bound work or result size. Narrow the scope or projection on `limit`. The host rejects malformed or unsupported values with `unavailable` instead of silently substituting an empty cell. Cursor history is bounded. An edit, a changed anchor, a different filter, a new day, an expired cursor or a revoked grant can require restarting at the first page. Discard previous pages on `stale` and let the user refresh. Revocation, workspace switches and extension disposal stop pending work.
