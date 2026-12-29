# Add a sidebar tree

In SDK 1.1.0, use `ctx.ui.registerSidebarTree` to show a nested list in
the workspace sidebar. The same list appears in the Plugins sheet on
mobile web and Android. The host renders the controls and identifies
the owner. Keep translated labels short and use stable IDs across updates.

Check `ctx.env.supports("sidebar-tree")` first. On older hosts, keep the
ordinary commands available. An extension can show its own entries and
receive their IDs without a note grant. To accept a note, declare
`notes.read` and check the grant before adding a `dropNote` command.

## Register and refresh

Register command handlers first. Use ordinary commands belonging to the
same extension. Both dynamic and manifest commands work. A handler can
also run from the command palette with no sidebar argument.

```ts
import type {
  Disposable,
  PluginContext,
  SidebarActionTarget,
  SidebarTreeItem,
  Workspace,
} from "@hashieh-ext/api";

export function showQueue(
  ctx: PluginContext,
  ws: Workspace,
  inspect: (id: string) => void,
) {
  if (!ctx.env.supports("sidebar-tree")) return;
  const command = ctx.plugin.id + ".inspect-queue";
  const action = ctx.commands.add<[SidebarActionTarget?]>({
    id: command,
    title: "Inspect queue item",
    run(target) {
      if (
        target?.kind === "open" &&
        target.workspaceId === ws.id &&
        target.treeId === "queue" &&
        target.itemId === "review"
      ) inspect(target.itemId);
    },
  });
  const entries = (count: number): SidebarTreeItem[] => [
    {
      id: "today",
      label: "Today",
      expanded: true,
      children: [
        {
          id: "review", label: "Review", count, badge: "New",
          icon: "M4 13l5 5 11-12", command,
        },
      ],
    },
  ];
  try {
    const tree = ctx.ui.registerSidebarTree(ws, {
      id: "queue",
      label: "Reading queue",
      items: entries(3),
    });
    const registration: Disposable & { refresh(count: number): void } = {
      refresh: count => tree.update(entries(count)),
      dispose() {
        tree.dispose();
        action.dispose();
      },
    };
    return registration;
  } catch (error) {
    action.dispose();
    throw error;
  }
}
```

`update(items)` replaces the entries together. Invalid input leaves the
previous tree in place. Stable branch IDs preserve expansion through
updates, remounts and reloads. `expanded` supplies the initial state for
a branch until the user chooses one. The host keeps recent choices on
this device per account, workspace, extension and tree. Only IDs and
expansion choices are saved. If device storage is full, choices last
for the current mount.

## Actions and drop targets

Every handler receives `workspaceId`, `treeId` and `itemId`. The latter
identifies the chosen entry or drop destination. The `kind` field
distinguishes four ways to invoke a command.

| Entry field | Kind | User action and extra fields |
| --- | --- | --- |
| `command` | `open` | Activate the item. |
| `actions` | `action` | Choose one of up to four commands under More actions. |
| `drop` | `drop` | Drop an item marked `draggable: true` from the same tree. `sourceId` identifies that item. |
| `dropNote` | `note` | Drop an internal note on the entry, or choose Use current note under More actions. `docId` identifies the note. |

Use Tab to reach each control, Enter or Space to activate it, and
Up, Down, Home or End to move between entries. Right expands a branch
in left-to-right layouts. Left expands it in right-to-left layouts.
The opposite key collapses it or moves to its parent.

On desktop, drag the item's handle to a destination. With touch or a
keyboard, choose Pick up and then Drop here. Escape or Cancel drop
cancels the choice. A subtree cannot be dropped into itself. The host
sends the IDs to the command. The extension decides how to change its
data and calls `update` to display the result.

For a note, desktop users can drag an item from All Docs. Use current
note provides a keyboard and touch alternative on a note page.
External files, URLs, other trees and raw drag data cannot supply a
note. The host checks membership and current read permission before
passing a connected note ID. An inaccessible or deleted note, a
disconnected server or a stale answer blocks the action. Local notes
work offline. The host never queues a drop for later.

Validate every command argument, including when a command can be called
by another extension. A sidebar choice grants no access to the note.
Use ordinary SDK reads and edits with their own permission checks.

## Lifetime and limits

Register once for each open workspace. Disposing a referenced command,
losing a required grant, changing account, closing the workspace or
stopping the extension removes the tree. Re-register it with the current
commands after reopening. An update invalidates pending choices for
the previous entries. Published pages do not show extension trees.

- Each extension can register four trees. The host accepts 16 in total.
- Each tree holds up to 128 entries across six levels. Register a small
  visible subset and replace it as the user navigates larger lists.
- Tree and item IDs use up to 64 ASCII letters, digits, underscores,
  periods or hyphens, beginning with a letter, digit or underscore.
- Labels and action titles use up to 100 UTF-16 units. Badges use up to
  24. Counts are integers from 0 to 999,999,999. Icons use a single
  SVG path in the same 24 × 24 view box as command icons.
- Duplicate trees report `conflict`. Oversized trees report `limit`.
  Malformed entries and unowned commands report `invalid`. A disposed
  handle reports `closed`.
