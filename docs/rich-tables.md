# Edit a native table

Use `ctx.tables` for an existing `affine:table` on a page. Check `ctx.env.supports("rich-tables")` first. The operations work on local pages and connected cloud pages. Reading needs `notes.read` and access to the note. An update also needs `workspace.write` and permission to edit the note. Older hosts can open the table in the app for the user to edit.

## Read only the cells you need

List rows and columns separately. Each page contains 50 entries by default. Choose a `limit` from 1 to 100. Pass `nextCursor` back as `cursor` on the same axis. Restart that list if the order changes and the cursor becomes `stale`. Use the returned IDs to address a cell so it stays the target even when someone moves a column.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function inspectFirstCell(
  ctx: PluginContext, docId: string, blockId: string, signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("rich-tables") ||
      !ctx.permissions.has("notes.read")) return;

  const [rows, columns] = await Promise.all([
    ctx.tables.page(ws, docId, { blockId, axis: "rows", limit: 1 }, { signal }),
    ctx.tables.page(ws, docId, { blockId, axis: "columns", limit: 1 }, { signal }),
  ]);
  const row = rows.items[0];
  const column = columns.items[0];
  if (!row || !column) return;

  const cell = await ctx.tables.cell(ws, docId, {
    blockId, rowId: row.id, columnId: column.id,
  }, { signal });
  return { cell, row, column };
}
```

`cell.text` is plain text. Each item in `cell.runs` describes the format of a range given by `offset` and `length`. These use JavaScript string indexes in UTF-16 units. Keep both ends on character boundaries. A space at a `protectedOffsets` position holds a native object such as a mention. Leave those positions and any separator between two objects in place. The read omits object details, private marks and unsupported style values.

## Change a range

Pass the version of the exact cell that the user saw. Use `format` for text already there. Omit a style field to keep its value. Set a boolean to `false` or a color or link to `null` to clear it. Unknown marks survive.

```ts
import type { PluginContext, TableCell } from "@hashieh-ext/api";

export async function highlightCell(
  ctx: PluginContext, docId: string, cell: TableCell, signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("rich-tables") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write") ||
      !cell.text || cell.protectedOffsets.length) return;

  const { blockId, rowId, columnId, version } = cell;
  return ctx.tables.update(ws, docId, {
    kind: "format", blockId, rowId, columnId, version,
    offset: 0, length: cell.text.length,
    style: { background: "yellow", bold: true },
  }, { signal });
}
```

Use `kind: "replace"` and include `text` to change a selection. Use `length: 0` to insert and `text: ""` to remove. A new string is plain unless you supply `style`. When the replacement is identical to the existing text, the host applies only the style fields you supplied. The remaining text and all other cells keep their original content.

## Set column width and background

The native editor applies fills across a row or column. A column's explicit fill takes precedence. `cell.background` reports the visible fill. The palette contains `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple` and `grey`. Use `null` to reset a fill. A returned `"unknown"` means the note contains a fill outside this palette. Omit that field to preserve it.

```ts
import type { PluginContext, TableColumn } from "@hashieh-ext/api";

export async function sizeColumn(
  ctx: PluginContext, docId: string, blockId: string, column: TableColumn,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !ctx.env.supports("rich-tables") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write")) return;

  return ctx.tables.update(ws, docId, {
    kind: "column", blockId, columnId: column.id, version: column.version,
    width: 196, background: "teal",
  });
}
```

Specify a width from 60 to 4096 pixels or use `null` to restore automatic sizing. For a row fill, pass `{ kind: "row", blockId, rowId: row.id, version: row.version, background: "blue" }`.

## Recover from interruptions

An update returns `{ status: "updated" }` after the local save. Cloud sync may still be pending. Each action checks current access. An unavailable cloud access check prevents the edit. Keep a draft when access changes, a request times out or the user disconnects. Pass an `AbortSignal` to cancel a pending request. If interrupted after applying the change, reread the target before asking to try again.

A change to the same cell invalidates its version. A style or position change invalidates the corresponding row or column version. Unrelated cells stay editable. On `stale`, refresh and let the user check the draft against the latest value. The host tracks up to 128 recent cell versions. Access changes, unloading a note, stopping an extension or switching workspaces can expire them. Reacquire IDs and versions in a restored or duplicated note.

When two devices independently add a row and a column, their intersection can lack a shared text value. That cell returns `unavailable`. Keep the draft and let the user check the table. Other cells remain editable. Reading the table and changing another cell with `ctx.tables` both leave that intersection untouched. The app’s whole-table Markdown editor can initialize missing cells even when someone edits a different cell. Refresh the table after a Markdown edit before using a saved draft.

If someone deletes a row or column while another device changes its size, fill or position, any leftover fields stay hidden. The editor, SDK and exports display only entries that have both their identity and their position.

A cell can have up to 65,536 UTF-16 units, 4,096 formatting runs and 256 inline objects for this API. Listing is bounded to 20,000 entries per axis and one million stored fields per table. On `limit`, open the table in the native editor. Deleting the extension leaves the note and its table readable in AFFiNE.
