# Add actions to the mobile app

SDK 1.1.0 provides `ctx.mobile.registerAction` on mobile web, Android and iOS. Check both `ctx.env.supports("mobile-actions")` and `ctx.env.platform`. Desktop and desktop web report `unavailable` on registration. An action belongs to the current workspace and account. Shared public pages do not accept registrations.

| Surface | Where the user finds it | Grants | Target details |
| --- | --- | --- | --- |
| `navigation` | Home, below the header | `workbench.navigate` | Workspace ID |
| `quick-create` | Actions beside New Page | `workspace.write` | Workspace ID |
| `share` | Current note's Share menu | `notes.read` | Workspace ID and note ID |
| `selection` | Action sheet in the current note's header when a selection exists | `notes.read` and `editor.observe` | Workspace ID, note ID and selected positions |

Keep titles short. The app displays your extension name beside each action. Existing tabs, keyboard tools and native sharing options stay in place. In a local workspace with no native sharing menu, registering a share action makes the Share button available for those actions.

## Open All Docs from Home

Declare `workbench.navigate` and provide a translation for `browseNotes`. Dispose this registration when your feature turns off. The host also removes it on account or workspace change, grant loss or extension unload. Register again in the new workspace if the feature is still enabled.

```ts
import type { Disposable, PluginContext } from "@hashieh-ext/api";

export function addShortcut(ctx: PluginContext): Disposable | undefined {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared ||
      !ctx.env.supports("mobile-actions") ||
      !["mobile", "ios", "android"].includes(ctx.env.platform) ||
      !ctx.permissions.has("workbench.navigate")) return;

  return ctx.mobile.registerAction(ws, {
    id: "browse",
    title: ctx.i18n.t("browseNotes"),
    surface: "navigation",
    async run(target, signal) {
      if (target.workspaceId !== ws.id || signal.aborted) return;
      await ctx.workbench.open(ws, { kind: "all" }, { signal });
    },
  });
}
```

## Handle a choice

The app invokes `run(target, signal)` only after a user chooses the item and the current target passes authorization. Cloud actions check workspace membership and access. Quick creation requires `Workspace_CreateDoc`. For a selection action that edits the current note, add `write: true` and declare `workspace.write`. The host checks both the editor and `Doc_Update`. Only `selection` accepts a `write` option.

Selection actions receive one to 32 positions in `target.places`. Each includes the block `id`, selection `kind`, `offset`, `length` and an opaque `revision`. Text positions count UTF-16 units. A whole block uses offset −1 and length zero. A cell identifies its surrounding table or database, and a canvas target identifies a block. Empty text cursors and mixed selections with unsupported shapes do not offer actions.

A share action receives the note ID. A selection action receives coordinates without selected text, block properties or file bytes. These callbacks confer no additional copy, publication or download rights. Use the applicable SDK methods and their permission checks for each operation. For example, [request a reviewed native clipboard copy](clipboard-transfer.md) to copy the current selection.

Use the supplied signal for asynchronous work and stop when it aborts. The app checks for page and selection changes up to dispatch, then allows your handler to navigate or edit. A second invocation of the same action is blocked while it runs. The handler has ten seconds. An unavailable cloud check, changed target or lost permission prevents delivery or cancels pending work. The user can retry after access returns or select again.

Use a distinct ID for each registered action in your extension. Start with an ASCII letter and use up to 64 letters, digits, underscores, dots or hyphens. Titles are single-line localized plain text of up to 100 UTF-16 units. Each surface accepts up to four actions per extension and twelve across the host.

Registration rejects a malformed action or duplicate ID with `invalid`, excess actions with `limit` and a missing grant with `permission_denied`. On older hosts or unsupported platforms keep an ordinary command available. The [manifest command API](manifest.md) can present actions on its supported surfaces.

Local workspaces can run these actions offline. Cloud actions require an online access check and do not queue an invocation. The host reports failure in the app if a selected item becomes unavailable. Any operation your handler starts follows that operation's sync and confirmation rules. A new tap starts a new invocation, so use the current revision when applying an edit and retain unfinished input if it fails.
