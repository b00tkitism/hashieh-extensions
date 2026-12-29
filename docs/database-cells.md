# Edit a native database cell

Use `doc.database(blockId)` for an existing `affine:database` block. Check `ctx.env.supports("database-cells")` first. The cell methods require `notes.read` and access to the note. For changes, the user also needs edit access and the extension needs `workspace.write`. An extension that reads author IDs must have `members.read`.

## Keep the formatting people can see

`cellInfo(rowId, columnId)` gives a detached snapshot of one cell. Use the stable row and column IDs even when the displayed order changes. For `title` and `rich-text` the snapshot includes plain `value`, style `runs`, `protectedOffsets` and a short-lived `version`. The special column ID `title` always addresses the first line of the row.

The example below highlights the first occurrence of a phrase the user chose. It keeps existing emphasis, links and marks added by other tools. If another edit wins the race, refresh the snapshot and show the user what changed.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function highlightPhrase(
  ctx: PluginContext,
  noteId: string,
  blockId: string,
  rowId: string,
  columnId: string,
  phrase: string,
) {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared || !phrase ||
      !ctx.env.supports("database-cells") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write")) return;

  const doc = await ctx.docs.get(ws, noteId, { requireContent: true });
  try {
    const cell = doc.database(blockId).cellInfo(rowId, columnId);
    if (cell.type !== "title" && cell.type !== "rich-text") return;
    const offset = cell.value.indexOf(phrase);
    if (offset < 0 || cell.protectedOffsets.some(
      i => i >= offset && i < offset + phrase.length
    )) return;
    const { version } = cell;
    return await ctx.docs.edit(ws, noteId, handle => {
      handle.database(blockId).editCell({
        rowId, columnId, version, kind: "format",
        offset, length: phrase.length, style: { background: "yellow" },
      });
    });
  } finally {
    doc.dispose();
  }
}
```

Run `editCell` inside `docs.edit` or `DocHandle.transact`. Group related edits into one transaction so the user can undo them together. Return or retain the edit result when offering Undo for a closed page. Dispose the document handle once you are done.

- `format` applies the supplied style fields to a nonempty range. Clear a boolean with `false` and a color or link with `null`. Named colors follow the editor palette.
- `replace` changes just that range. Pass `length: 0` to insert and `text: ""` to remove. A new string starts plain unless you supply `style`. If the string already matches the selected text, only the specified style fields change.
- Offsets and lengths use UTF-16 units, as in JavaScript strings. Keep both ends on character boundaries. A protected space represents a reference, mention, formula or footnote. Keep the space and any separator between two protected objects. Snapshots omit private marks and object details.
- A rich cell supports up to 65,536 UTF-16 units, 4,096 style runs and 256 protected positions. The host rejects a change that would exceed those limits. Empty rich cells stay empty until their first insertion.

## Set a native value

Use `kind: "set"` for scalar values. Include the type returned by `cellInfo`. A type mismatch or invalid value fails before the host updates the cell.

```ts
import type { Database } from "@hashieh-ext/api";

// Call during the document transaction.
export function setIssueLink(db: Database, rowId: string, columnId: string) {
  const current = db.cellInfo(rowId, columnId);
  if (current.type !== "link") return;
  db.editCell({
    rowId, columnId, version: current.version,
    kind: "set", type: "link", value: "https://example.test/issue/81",
  });
}
```

| Native field | Value |
| --- | --- |
| `link` | An HTTP, HTTPS or mailto URL, or an empty string to clear the field. Inline links use the same URL rules. Links cannot contain credentials, literal whitespace or direction controls. Maximum length is 4,096. |
| `text` | A plain string of up to 65,536 UTF-16 units in an existing text column. |
| `number`, `date` | A finite number or `null`. Dates use integer milliseconds since the Unix epoch. |
| `progress`, `checkbox` | A number from 0 to 100 for progress. A boolean for a checkbox. |
| `select`, `multi-select` | An option ID or `null` for one choice. Use an array of distinct IDs for multiple choices. Get IDs from `db.columns()`. |

## Read system fields

`db.systemFields(rowId)` reports the underlying paragraph or list kind, the to-do completion flag when applicable, creation and update timestamps, and creator and updater IDs. Missing values and unavailable author IDs are `null`. On an existing view, `cellInfo` can read `created-time`, `created-by` and `type` even if the corresponding column is hidden. A column backed by the native creation date computes the same value. All computed cells return `readonly: true` and `version: null`. Use the structural row kind to choose an icon in your own UI.

## Handle conflicts and unsupported data

- Treat a version as a short-lived precondition. It covers one cell and its column. The host retains the 128 most recent versions for this extension and workspace session. Changing grants, switching workspaces or stopping the extension expires them. On `stale`, read again before offering another edit.
- The host edits existing rich text in place. Concurrent changes to different cells or different parts of a shared text can merge. Concurrent scalar writes or the first insertion by two peers creating the same missing rich cell follow the native one-value conflict rule. One value can win. Local saves can still be waiting for cloud sync.
- In older databases and some imported notes, a row may lack a shared place to store its cells. Reading, title editing and unchanged values still work. An attempted first write to another column returns `unavailable`. Have one person fill a non-title cell in the native database, wait for that change to sync and read the row again before attempting another edit. On mobile devices without native database editing, use a desktop editor for this step.
- A missing row or column returns `not_found`. The host declines ambiguous placement, unsupported rich objects, unknown or extension-owned columns, hidden image URL fields and cells that still contain deleted option IDs. Open the native database for the user when you receive `unavailable`. A database with over 1,024 columns or a selected field with over 1,000 options exceeds the inspection limits.
- Permission checks run on each call. If access ends, stop showing the data and release the handle. On `read_only`, keep the cell in display mode. On `invalid` or `limit`, let the user adjust the value or choose a smaller range.

The host suite `database-cells.test.mjs` checks native round-trips, peer merges, permissions and Undo. The browser check `test/integration/database-cells.mjs` uses a separate typed SDK fixture and inspects the rendered cells after reopening the page.
