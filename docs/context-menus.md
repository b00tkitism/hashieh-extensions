# Add an action to a native menu

On SDK 1.1.0, check `ctx.env.supports("context-menus")` for navigation and
desktop tab menus. The user chooses an entry in the app. Its callback gets
the approved target in the current workspace. Merely opening or dismissing
the menu does not call the extension.

| Where | Register with | Required access and result |
| --- | --- | --- |
| Folder, collection or tag | `ctx.ui.registerMenuAction` with `folder`, `collection` or `tag` | `notes.read` and the relevant workspace permissions give the existing item's ID |
| Sidebar or mobile Home section | `ctx.ui.registerMenuAction` with `sidebar` | `workbench.read` gives `organize`, `favorites`, `tags` or `collections` |
| Desktop tab | `ctx.ui.registerMenuAction` with `tab` | `notes.read` and `workbench.read` give an authorized [layout](workbench-layout.md) tab, clicked pane ID and layout version |
| Attachment or image | [`ctx.attachments.registerAction`](attachments.md) | The file's source note and block are checked on each click |
| Selected canvas items | [`board.registerAction`](canvas-actions.md) | Register on the active canvas with placement `selection` or `frame` |
| Database row or cell | [`ctx.ui.registerDatabaseAction`](database-actions.md) | Bind a registered command to the selected rows or cell |

For example, show an existing tag in the native workbench. Declare
`notes.read` and `workbench.navigate` in the manifest. The second permission
is needed here because the example also navigates.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export function addTagAction(ctx: PluginContext, ws: Workspace, title: string) {
  if (
    !ctx.env.supports("context-menus") ||
    !ctx.env.supports("workbench-navigation") ||
    !ctx.permissions.has("notes.read") ||
    !ctx.permissions.has("workbench.navigate")
  ) return;
  return ctx.ui.registerMenuAction(ws, {
    id: "showTag",
    menu: "tag",
    title,
    async run(target, signal) {
      if (target.menu !== "tag") return;
      await ctx.workbench.open(ws, { kind: "tag", id: target.id }, { signal });
    },
  });
}
```

Use a localized title of 1 to 90 characters. The host adds the extension ID.
Choose an ID starting with a Latin letter, followed by up to 63 letters,
digits, dots, underscores or hyphens. It must be unique within that menu for
this extension. There are 16 navigation and tab actions per extension
and 64 in total. Invalid, duplicate and excessive registrations report
`invalid`, `conflict` and `limit` respectively.

On the web and mobile, registering a tab action returns an `unavailable`
error. Check `ctx.env.platform === "desktop"` first. Use the existing native
menus if the feature is missing. In the sidebar, use the section's More
button or the individual item's menu. On desktop, right-click a tab. No
filesystem paths, history, window handles, private URLs or native events are
included. A tab with an unreadable pane cannot be delivered. A layout
operation such as moving the tab requires its own permission and checks.

Navigation and tab actions run once per choice. They cannot overlap another
run of the same action. Complete work within 30 seconds, pass the supplied
signal to async calls and stop on cancellation. Local targets work offline.
Cloud targets require a current server response and synchronized metadata
where applicable. A stale selection needs a new menu click. Offline or
denied work is never queued for replay.

Dispose the registration to remove the item and stop pending work. A lost
grant, account or workspace change, or stopping the extension also ends the
registration. Register again only in the newly authorized context. No menu
action changes the user's stored items by itself.
