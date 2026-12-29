# Follow editors in the current window

Use the `editor-lifecycle` feature with the `editor.observe` and `notes.read` permissions. A write permission is unnecessary. The methods never return a DOM node, editor, selection or note contents. On a host without this feature, use workspace navigation events if note-level information is sufficient. Leave pane-specific controls off.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export function activate(ctx: PluginContext) {
  const ws = ctx.workspaces.current;
  if (!ws || !ctx.env.supports("editor-lifecycle") ||
      !ctx.permissions.has("editor.observe") ||
      !ctx.permissions.has("notes.read")) return;

  const sub = ctx.editor.watchInstances(ws, update => {
    if (update.status === "unavailable") {
      // Clear any controls or cached rows until a fresh snapshot arrives.
      return;
    }
    const editing = update.editors.find(
      row => row.ready && row.focused && row.role === "editor",
    );
    // Address UI by editing?.instanceId. Multiple panes can show one note.
    void editing;
  });
  ctx.subscriptions.push(sub);
}
```

For a single snapshot, use `await ctx.editor.instances(ws, { signal })`. A subscription sends an initial snapshot and coalesces changes while access is being checked. Each successful update replaces the full list. Brief mounts or focus transitions between snapshots may never be visible. The first update can include creation, readiness, activation and focus together.

- `instanceId` identifies this mount. `paneId` identifies the containing pane for its lifetime. Both are opaque and temporary. A mode change may replace the editor in the same pane. A note can have several mounted views with the same `docId`.
- `role` is `editor`, `peek` or `preview`. Previews are read-only. `split` is true in a split workbench. Controls available on desktop can be absent on a phone.
- `ready` means the root has rendered. It gives no guarantee that sync has completed. `active` follows the app's selected view. `focused` follows keyboard focus within an editor while its window has focus. A toolbar can take focus without changing the active view. `readonly` reflects the mounted surface. Check access again through the intended write API.
- Each entry in `changes` has an `instanceId` and a type. `created`, `ready`, `focus`, `blur`, `activation`, `layout`, `mode` and `readonly` refer to the current list. `disposed` drops the old ID when an editor closes or the note becomes inaccessible. Losing visibility does not reveal why. Match mode changes between consecutive snapshots using the same pane and note.

Local workspaces work offline. In a cloud workspace the host checks current membership and the readable notes in view. It refreshes on editor or access changes and periodically while watching. On `offline`, `timeout` or `unavailable`, hide existing rows and wait for recovery. On `permission_denied`, stop using the data. A denied subscription ends. An explicit abort, revoked permission, workspace or account change, or extension stop also ends observation, possibly without a final callback. Clear your own state on those transitions. Start a new subscription for a new workspace.

There are at most eight watchers per activation and 128 visible editors per snapshot. The host also limits work to 512 mounted candidates. `limit` never returns a truncated editor list. Pass an `AbortSignal` or call `dispose()` on a watcher when no longer needed. Reinstalling the extension does not restore any subscriptions or identifiers.
