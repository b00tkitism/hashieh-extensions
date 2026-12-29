# Find rows in the current native database

Use `ctx.databaseInteraction` in SDK 1.1.0 from a command, panel or other extension surface. Check `database-interaction`, declare `notes.read` and `editor.observe`, and use the database block ID on the active page. The host resolves the mounted table or Kanban board, including its current tab and selection. If the note is open twice, the focused or most recently used editor takes precedence.

## Reveal the first selected row

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function revealFirstSelected(
  ctx: PluginContext,
  blockId: string,
  signal: AbortSignal,
) {
  const ws = ctx.workspaces.current;
  const docId = ws?.activeDocId;
  if (!ws || ws.shared || !docId ||
      !ctx.env.supports("database-interaction") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("editor.observe")) return;

  const api = ctx.databaseInteraction;
  let cursor: string | undefined;
  do {
    const page = await api.state(ws, docId, blockId, { cursor, signal });
    const row = page.rows.find(item => item.selected);
    const columnId = page.columnIds[0];
    if (row && columnId) {
      const { viewId, version } = page;
      const { rowId, index } = row;
      const target = { blockId, viewId, version, rowId, index };
      return await api.revealCell(ws, docId, {
        ...target, columnId, focus: !page.readOnly,
      }, { signal });
    }
    cursor = page.cursor;
  } while (cursor);
}
```

`state` reads up to 50 row occurrences by default. Choose a `limit` from 1 to 100. Follow each opaque `cursor` to continue. The visible order includes rows outside the viewport, applies native search, filters, sorting and grouping, and skips hidden or collapsed rows. `count` covers the entire result. A multi-select row can occur in multiple groups. Use its zero-based `index` and `rowId` together to identify the occurrence the user chose.

`selection` distinguishes table ranges and rows from Kanban cells, cards and groups. Each occurrence reports `selected`, including the rows covered by a selected range or group. `focus` gives the native cell, occurrence and editing state, or null. `columnIds` lists visible properties and the board's title field. Use [the native cell API](database-cells.md) separately for cell contents.

## Choose a native action

- `revealCell` scrolls a rendered cell into view. Pass `focus: true` to select it without entering edit mode. A virtualized cell outside the rendered window can be unavailable until the user scrolls closer.
- `openRow(ws, docId, target, { signal })` opens the native row panel and waits for that row to appear. The panel includes editing controls, so the host checks current document update rights. Titles containing a linked note are unavailable to prevent redirection to a different document.
- On a read-only document or a mobile view with editing disabled, read state and reveal a cell with `focus: false`. The native panel and selection actions return `unavailable`. When the user is composing or editing, wait for the edit to finish before changing the view.
- Check `ctx.env.supports("database-grouping")` for `setGroupCollapsed(ws, docId, { blockId, viewId, version, groupIndex, collapsed }, { signal })`. Use an `index` from `state.groups`. Collapsing a group updates the current user's native table display. The response gives the resulting `collapsed` flag. Use [saved database settings](database-settings.md) to change a shared grouping rule.

`groups` lists visible group headers in order, including empty groups where enabled. An ungrouped view has an empty list. A null `collapsed` value means the header cannot currently be toggled, including Kanban. A group key is available for select, multi-select, checkbox, date, rich text, title and number columns. Other types return a null key. Treat keys as data. Use the group index to act on a header.

## Handle changes and interruptions

Reread state after an action. A `stale` result means the view, ordering, selection, document or access changed. Discard old pages and let the user choose again. A hidden or mismatched occurrence may return `not_found`. `unavailable` also covers inactive pages, custom views and missing native controls. Wait for the view to be ready before retrying. Close other detail panels or finish composing on `busy`.

Local workspaces can use local data offline. Cloud workspaces must reconnect to confirm access. Revocation, workspace switches and extension disposal invalidate pending calls. Use an `AbortSignal` when your own panel closes. Cancellation stops pending work. A native panel already opened belongs to the user. These actions have no document undo step.

The host bounds each view to 512 columns, 512 groups and 200,000 visible occurrences. A single explicit row or card selection is limited to 4,096 entries. Narrow the view or selection on `limit`.
