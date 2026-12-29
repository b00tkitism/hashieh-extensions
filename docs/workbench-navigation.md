# Navigate a workspace

Use `ctx.workbench` in SDK 1.1.0 to open native pages in the active pane
and control the desktop sidebars. Check `workbench-navigation` before using
these methods. Hide unsupported controls on older hosts.

| Action | Required grants |
| --- | --- |
| Read sidebar visibility with `sidebars` | `workbench.read` |
| Show or hide a sidebar with `setSidebar` | `workbench.navigate` |
| Open All Docs, Trash, the tag list or the collection list | `workbench.navigate` |
| Open a specific tag or collection by ID | `workbench.navigate` and `notes.read` |

## Open an existing page

Offer navigation as a user action, for example from a command. These
destinations work on desktop, web, mobile web and Android. The app handles
history, keyboard and touch navigation, labels and reading direction.

```ts
import type {
  PluginContext,
  WorkbenchDestination,
  Workspace,
} from "@hashieh-ext/api";

export async function goTo(
  ctx: PluginContext,
  ws: Workspace,
  destination: WorkbenchDestination,
  signal: AbortSignal,
) {
  if (
    !ctx.env.supports("workbench-navigation") ||
    !ctx.permissions.has("workbench.navigate") ||
    ("id" in destination && !ctx.permissions.has("notes.read"))
  ) return;
  await ctx.workbench.open(ws, destination, { signal });
}
```

Pass `{ kind: "all" }`, `{ kind: "trash" }`, `{ kind: "tags" }` or
`{ kind: "collections" }`. For a single item use `{ kind: "tag", id }`
or `{ kind: "collection", id }`, with the ID from `ctx.tags.list(ws)` or
`ctx.collections.list(ws)`. Names and URLs are invalid. The host checks
that the target still exists and won't expose its name to the caller.
Opening Trash leaves the items untouched.

The promise resolves once the active pane accepts the destination. Its
contents can still be loading. Opening the current destination again
keeps one history entry. A new request supersedes a pending one from the
same extension. If the user navigates elsewhere or changes panes first,
the old request expires, even if they return.

## Show or hide a sidebar

`navigation` controls the main workspace sidebar. `tools` controls the
panel with the current pane's tabs. Both booleans describe persistent
visibility. A temporary hover preview leaves that state unchanged.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function showTools(
  ctx: PluginContext,
  ws: Workspace,
  signal: AbortSignal,
) {
  if (
    !ctx.env.supports("workbench-navigation") ||
    !ctx.permissions.has("workbench.navigate") ||
    !["web", "desktop"].includes(ctx.env.platform)
  ) return;
  await ctx.workbench.setSidebar(ws, "tools", true, { signal });
  if (ctx.permissions.has("workbench.read")) {
    return ctx.workbench.sidebars(ws, { signal });
  }
}
```

Use a definite boolean. Setting an already-open panel to `true` is safe.
Requests for the same panel supersede each other. Mobile layouts return
`unavailable` for both sidebar methods. The app retains the user's layout
when the extension stops.

## Access and interruptions

These actions affect the current device. Local workspaces work offline.
Connected workspaces need live membership and workspace read and sync
permissions. Tags require property access. Collections also require
organization access. A read-only member with the relevant rights can
navigate. Published pages and guests without workspace access are
excluded. Nothing is queued on disconnect.

Pass an `AbortSignal` to cancel before dispatch. Changing accounts or
workspaces, revoking a required grant or stopping the extension cancels
pending work. Reinstalling does not retry it. A committed navigation
remains in normal app history.

- `stale` means the target pane, page or requested sidebar changed. Let the
  user decide whether to try again.
- `not_found` means a named item no longer exists. Refresh the list.
- `busy` can mean a resize or sync is in progress. `unavailable` can mean
  a preview or confirmation is still open, or that this layout doesn't
  have the requested controls. Leave decisions to the user.
- `permission_denied` means the grant or workspace rights are insufficient.
  A disconnected workspace reports `offline`. A request times out after
  ten seconds with `timeout`.


See [Tabs and panes](workbench-layout.md) to arrange the desktop workspace.
