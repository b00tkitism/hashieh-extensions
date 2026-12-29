# Configure saved database views

Use SDK 1.1.0. Check `saved-database-views` before reading settings, renaming, reordering or copying. Check `database-sorting` before changing sort keys and `database-filters` before changing filters. On older hosts, keep `db.views()` for basic descriptors and leave settings to the native controls.

Use the database on an open document handle. Declare `notes.read` and, for changes, `workspace.write`. A write also requires an editable document. Work inside `doc.transact` or `ctx.docs.edit`. The usual document permissions, workspace session, undo and synchronization rules apply. Local workspaces can use local data offline. A cloud edit can wait for synchronization when the host still has a writable local document. Unknown write access cannot approve an edit. A closed document or expired session needs a new handle.

## Rename and reorder

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function makeView(
  ctx: PluginContext, docId: string, databaseId: string,
) {
  const ws = ctx.workspaces.current;
  if (!ws || !ctx.env.supports("saved-database-views") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write")) return;

  await ctx.docs.edit(ws, docId, doc => {
    const db = doc.database(databaseId);
    const [first, second] = db.views();
    if (!first || !second) return;
    const source = db.viewSettings(second.id);
    db.updateView(source.id, {
      version: source.version,
      name: "This week",
      before: first.id,
    });
    const moved = db.viewSettings(source.id);
    db.copyView(moved.id, {
      version: moved.version,
      name: "Next week",
      before: null,
    });
  });
}
```

Omit `before` to leave a tab in place. Copies follow the original by default. Use another tab ID to insert before it, or null to move to the end. `copyView` returns the new ID. A copy shares the database rows and columns but has independent settings. A moved tab keeps its original ID, settings and links. Tab order is saved separately so a move can merge with edits to that same tab. Concurrent changes to the same setting or to the tab order follow the host's conflict resolution rules.

Pass the version the user reviewed. Read settings again after each change. The version covers the view, tab order, column IDs, types and option IDs. It excludes unrelated edits to row values. On `stale`, reload and let the user review the new state. Avoid blindly retrying a copy. Access changes invalidate versions. `not_found` means a referenced item is missing. Invalid combinations return `invalid`. Leave unavailable fields alone. The maximums are 256 tabs, 512 stored columns and a bounded settings tree per view. A proposal exceeding the budget returns `limit` before writing.

## Sort and filter

```ts
import type { Database, PluginContext } from "@hashieh-ext/api";

export function showUpcoming(
  ctx: PluginContext, db: Database, viewId: string,
  dueColumn: string, pointsColumn: string,
) {
  if (!ctx.env.supports("saved-database-views") ||
      !ctx.env.supports("database-filters") ||
      !ctx.env.supports("database-sorting")) return;
  const view = db.viewSettings(viewId);
  if (!view.sort || !view.filter) return;
  db.updateView(viewId, {
    version: view.version,
    sort: [
      { columnId: pointsColumn, direction: "desc" },
      { columnId: "title", direction: "asc" },
    ],
    filter: {
      mode: "all",
      conditions: [
        { columnId: pointsColumn, operator: "greaterOrEqual", value: 1 },
        { mode: "any", conditions: [
          { columnId: dueColumn, operator: "empty" },
          { columnId: dueColumn, operator: "before", value: { daysFromToday: 7 } },
        ] },
      ],
    },
  });
}
```

Call this helper inside a document edit. A sort replaces up to 32 distinct keys in priority order. Ties use the next key. `db.rows()` keeps the manual order. Sorting also takes precedence over manual order inside a group. Setting `sort: []` restores manual order. Missing columns drop out of the effective sort on read. Omitted settings remain unchanged.

A filter replaces the entire condition tree. Use an empty top-level group to clear it. Group mode `all` requires every condition and `any` requires one match. Keep nested groups nonempty. Use at most eight group levels and 100 rules and nested groups in total. The SDK returns null for an incomplete or unsupported native filter. Only replace it when the user explicitly intends to discard that filter.

| Column | Operators | Operand |
| --- | --- | --- |
| Any | `empty`, `notEmpty` | None |
| Checkbox | `checked`, `unchecked` | None |
| Title, text, rich text, link | `is`, `isNot`, `contains`, `doesNotContain`, `startsWith`, `endsWith` | Text up to 4,096 UTF-16 units |
| Number, progress | `equal`, `notEqual`, `greaterThan`, `lessThan`, `greaterOrEqual`, `lessOrEqual` | Finite number |
| Date, creation time | `before`, `after` | Millisecond timestamp or `{ daysFromToday: 1 }` |
| Select | `oneOf`, `notOneOf` | 1–256 distinct option IDs |
| Multi-select | `containsAny`, `containsNone`, `containsAll`, `missingAny` | 1–256 distinct option IDs |

Dates compare strictly before or after the instant. Relative days use each viewer's local midnight. Zero means the start of today, one means the start of tomorrow. Offsets range from −36,500 to 36,500 whole days. The native view updates at midnight and on return to the window. An older client can show the absolute date saved at the time of the change. Picking a fixed date in the native editor replaces the relative rule.

## Configure grouping and column layout

Use `database-grouping` for grouping rules and `database-layout` for columns and card headers. Check both features before submitting a combined change. If either is missing, leave the corresponding controls in the app. Make the change on the same document the user reviewed, in a transaction.

```ts
import type { Database, PluginContext } from "@hashieh-ext/api";

export function groupTable(
  ctx: PluginContext, db: Database, viewId: string,
  statusId: string, pointsId: string,
) {
  if (!ctx.env.supports("saved-database-views") ||
      !ctx.env.supports("database-grouping") ||
      !ctx.env.supports("database-layout")) return;
  const view = db.viewSettings(viewId);
  if (view.type !== "table" || !view.layout ||
      view.grouping === undefined) return;
  const status = db.columns().find(field => field.id === statusId);
  if (status?.type !== "select" || !status.options) return;
  const ids = view.layout.columns.map(field => field.id);
  if (!ids.includes(pointsId)) return;
  db.updateView(viewId, {
    version: view.version,
    grouping: {
      columnId: statusId,
      showEmpty: true,
      order: status.options.map(option => option.id),
      direction: "asc",
    },
    layout: {
      order: [pointsId, ...ids.filter(id => id !== pointsId)],
      columns: [{ id: pointsId, visible: true, width: 220, statistic: "sum" }],
    },
  });
}
```

A table with no grouping has `grouping: null`. Use null to ungroup a table. A board needs a group. An unavailable grouping has an undefined value. Leave the grouping out of a patch to keep the current rules. Boards accept select, multi-select and checkbox groups. Tables also support title, rich text, number and date groups. If a column was deleted, you can explicitly select a replacement or clear table grouping. The date intervals are `relative`, `day`, `weekSunday`, `weekMonday`, `month` and `year`. Date groups use native chronological ordering. Change their direction with `asc` or `desc`.

- `order` is the base group order before direction is applied. It accepts a list of first keys. Remaining groups keep their native order. Select keys are option IDs and `Ungroups` identifies the group for empty values. Checkbox keys are `true` and `false` as strings. For dynamic groups, saved order can omit groups that the current rows produce. Read actual group keys using [database interaction](database-interaction.md). At most 2,048 group entries can be saved.
- `showEmpty` asks the app to show groups without rows. `hidden` replaces the list of groups hidden for everyone. For local expansion and collapse, use `ctx.databaseInteraction.setGroupCollapsed` on a visible table. A board reports null for collapse. This choice stays in the current session, scoped to the current account and view.
- Reordering groups retains per-group manual row positions. Switching the grouping field or date interval starts a new set of groups. A filter, sort or column edit leaves grouping untouched.
- Layout order lists every column once, including hidden fields. Supply only the columns to change in `columns`. Table widths use pixels, from 100 to 4,096, or from 34 for a checkbox. A table needs at least one visible column. Set a table statistic to null to clear it. Numeric calculations require number or progress fields.
- Board properties use the same order and visibility settings. A header gets its title from a title or text column via `cardTitle`. Use null to remove it. `cardIcon` toggles the native type icon. Header fields are separate from the properties in the card body. Board widths and table-only calculations return `unavailable`. A null layout indicates an unsupported view.
- Concurrent field updates merge when the stored column or group order is unchanged. Reordering replaces an ordered list. Two offline edits to that same list or setting follow the app's normal conflict resolution. Check the saved values after reconnection. Dispose document handles and discard cached versions on account, permission or workspace changes.
