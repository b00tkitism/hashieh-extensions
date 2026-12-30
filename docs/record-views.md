# Saved record views

Use `ctx.env.supports("record-views")` and prepare the [registered type](./structured-records.md) before offering saved views. Each view holds a layout, ordered column keys, a reusable query and its audience. The extension renders the layout using the returned page. The host provides the review, authorization, storage and query execution.

| Operation | Extension permissions | Additional requirements |
| --- | --- | --- |
| List, resolve a link or open a view | `records.read` | Read access to the type and every referenced field |
| Save, edit or remove a private view | `records.read`, `records.write` | Approval in the app and creation, change or deletion rights |
| Save, edit or remove a shared view | The private permissions plus `records.share` | A connected workspace, server sharing rights and approval |

A private view belongs to the current account and extension. A shared view is available only to members who still have access to its full definition. An owner can edit or remove their own view. An authorized administrator can manage other owners’ shared views. Sharing requires permission for the referenced fields and literal reference targets. Every operation checks current permissions, including the query, so losing access to a filter can hide a whole view. Only authorized rows contribute to totals. The page returns the selected values, while fields used solely to group or measure data can still contribute to aggregates.

## Save and reopen

```ts
import type { PluginContext, RecordViewLink, Workspace } from "@hashieh-ext/api";

async function saveList(ctx: PluginContext, ws: Workspace) {
  if (!ctx.env.supports("record-views")) return;
  const result = await ctx.records.views.save(ws, "task", {
    definition: {
      name: "My list",
      visibility: "private",
      layout: "list",
      columns: ["title"],
      query: {},
      default: false,
    },
  });
  if (result !== "cancelled") return result.link;
}

async function showPage(ctx: PluginContext, ws: Workspace, link: RecordViewLink) {
  const { view, page } = await ctx.records.views.open(ws, link, { first: 20 });
  if (!page.next) return [page];
  const next = await ctx.records.views.open(ws, link, {
    first: 20,
    after: page.next,
    snapshot: page.snapshot,
    expected: view.version,
  });
  return [page, next.page];
}
```

A link is an opaque string. It stays valid through a rename or layout change and contains no query literals. It identifies a workspace, extension, type and view. Opening a foreign link is refused. Recheck a stored link with `get` or `open` before using its definition. A stale page or version calls for a fresh read.

- `list(ws, type)` returns the authorized views with personal entries first. Prefer the current account’s default, then the shared default.
- `save(ws, type, { link, expected: view.version, definition })` replaces a view after review. Keep its visibility unchanged. For a different audience, create a separate view and review what it will disclose.
- `remove(ws, view)` returns `"removed"` or `"cancelled"`. Removal invalidates the link and leaves the records untouched.
- The host shows the exact old and new definitions. Rejecting a change leaves prior data in place. Pass `{ signal }` to cancel before dispatch. If the connection drops after approval, reload the list before retrying.

## Limits and deployment

Each type supports 32 private views per account and 32 shared views. Clear an existing default before setting another for the same audience. If a policy change hides the current default, replacing it can return `conflict` while the list shows no default. Ask the workspace owner to restore access to the relevant fields first. A private default remains under its owner’s control. For a shared default, a workspace administrator with the necessary field and sharing rights can clear it. Names may contain 1–128 characters. Use 1–64 distinct column keys. A definition fits within 4 KiB of UTF-8 JSON. Layouts are `list`, `table`, `cards` and `board`. A board requires `query.groupBy`. Store filters, search, grouping, aggregate and sort options in `query`. See [expressions, relationship paths and grouped pages](./record-expressions.md) for additional query options. Supply page options only to `open`.

Local workspaces keep private views in account-specific device record storage. They support column projection, layouts and pagination offline. Sharing, filters, search, sort, grouping and measures require the online record service. Private definitions stay out of shared workspace notes. Connected workspaces use the server even for private views. An unavailable server cannot fall back to a cached definition.

Deploy the record type tables and the `20261229143500_extension_views` migration before enabling the server handlers. Existing types start with no views. A rollback can disable these handlers and keep the view table for a later upgrade. Dropping that table destroys saved definitions and their links. It leaves record rows intact.
