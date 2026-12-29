# Tabs and panes

Use `ctx.workbench` with SDK 1.1.0 and the `workbench-layout` feature.
Hide the controls when the feature is missing. Read access requires
`workbench.read` and `notes.read`. Changing a layout also requires
`workbench.manage`. A separate [navigation API](workbench-navigation.md)
opens workspace pages and controls the sidebars.

`layout(ws)` describes supported views in the current window and workspace.
The browser and mobile apps expose the current view and return
`desktop: false`. Use the app's own controls there. Changing the layout
returns `unavailable` outside the desktop app.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function splitCurrent(
  ctx: PluginContext,
  ws: Workspace,
  signal: AbortSignal,
) {
  if (
    !ctx.env.supports("workbench-layout") ||
    !ctx.permissions.has("workbench.read") ||
    !ctx.permissions.has("notes.read") ||
    !ctx.permissions.has("workbench.manage")
  ) return;
  const { desktop, version, tabs } = await ctx.workbench.layout(ws, { signal });
  const tab = tabs.find(t => t.active);
  const pane = tab?.panes.find(p => p.active);
  if (!desktop || !pane || !tab || tab.panes.length >= 5) return;
  return ctx.workbench.changeLayout(
    ws, { version, action: "split", paneId: pane.id }, { signal },
  );
}
```

Each tab has an opaque ID, an active flag, a pinned flag and its panes.
Panes describe a readable document by ID or a native destination such as
All Docs, Trash, tags or collections. The active tab includes the fraction
of its width given to each pane. A tab with an unknown or inaccessible
view is omitted as a whole. A result can have no active tab. The host checks
at most 64 candidate tabs and 96 panes in this workspace. Exceeding these
limits returns `limit`.

## Changing the layout

Supply the current `version` with exactly one action. Always read again
after a change. IDs belong to the snapshot and should never be stored.

| Action | Arguments and effect |
| --- | --- |
| `focusTab` | `tabId` selects another tab in this workspace. |
| `moveTab` | `tabId` moves before another unpinned tab ID in `before`. Use `null` to move after the last permitted unpinned tab. |
| `closeTab` | `tabId` requests closing an unpinned background tab and all its panes. |
| `focusPane` | `paneId` makes a pane active. |
| `movePane` | `paneId` moves before the pane ID in `before`. Use `null` for the end. |
| `split` | `paneId` opens its page beside it and focuses the new pane. The app allows up to five panes and rebalances narrow panes if needed. |
| `resize` | `paneId` and `fraction` divide the space occupied by this pane and its right neighbor in layout order. A value of 0.6 gives this pane 60% of their combined space. Each must still have at least 20% of the window. |
| `closePane` | `paneId` requests closing one of two or more panes. |

Pane actions apply to the active tab only. The host names every affected
view in its own close prompt. Cancelling leaves the layout unchanged and
returns `{ status: "cancelled" }`. Each later close requires a new review.
Success returns `{ status: "applied" }`. Closing a pane or tab leaves the
notes in the workspace.

## Changes while waiting

These are local window operations. Cloud workspaces must be online to
verify current access. No action is queued. A pending writer, unsent
comment, reply or edit, failed note save, unfinished startup or another
close review can return `busy`. Let the user finish their work.

The host checks the active account, workspace, grants, layout and reviewed
targets again. If a view, grant or account changes, discard the previous
selection. On `stale`, read the layout again. On `offline`, reconnect.
On `invalid`, correct the target or fraction. On `unavailable`, use the
app's ordinary controls. Aborting, stopping the extension or changing
workspaces cancels pending review. If a tab command was already dispatched,
a timeout or cancellation can arrive before the result. Inspect the new
layout before offering any retry. Never replay a close automatically.
