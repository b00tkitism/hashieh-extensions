# System-wide shortcuts

SDK 1.1.0 adds `ctx.systemShortcuts` on desktop. Check `ctx.env.supports("system-shortcuts")` and the separate `shortcuts.system` grant. On another platform or an older host, keep the command accessible from the app. A request on an unsupported platform rejects with `unavailable`.

Only an existing app command owned by this extension can be bound. It needs a registered handler, takes no arguments from the shortcut and cannot depend on an editor selection. Add it with `ctx.commands.add` or declare it and register its handler first. Ask from a visible user action after the workspace opens. For an extension whose ID ends in `sample`, the following function requests a shortcut for its existing `sample.open` command.

```ts
import type { PluginContext, WorkspaceInfo } from "@hashieh-ext/api";

export async function offerShortcut(ctx: PluginContext, ws: WorkspaceInfo) {
  if (
    !ctx.env.supports("system-shortcuts") ||
    !ctx.permissions.has("shortcuts.system")
  ) return;
  const command = "sample.open";
  const result = await ctx.systemShortcuts.request(ws, command, "$mod+Shift+F8");
  if (result === "registered") {
    return ctx.systemShortcuts.current(command);
  }
  return null;
}
```

## Choosing keys

Use `$mod+Shift+F1` through `$mod+Shift+F12`, or `$mod+Alt+Shift+A` through `$mod+Alt+Shift+Z`. The app uses Command on macOS and Control elsewhere. Single keys, ordinary typing and multi-step shortcuts are invalid. Allow up to four active assignments per extension and eight per tab. Device policies, keyboard layouts and other apps may reserve additional keys.

The app shows the extension, account when applicable, workspace, command, current keys and proposed keys. The shortcut can run while other apps have focus. Every registration and change requires a new decision. `"conflict"` means the app, editor, another extension or the operating system already uses the keys or could not register them. `"cancelled"` means the user declined. Either leaves the prior assignment in place. A stale target must be reviewed again.

## Changing or ending a shortcut

Call `request` again with the same command and new keys. Users can change or remove active system shortcuts in [Review access](publishing.md#review-access) from the desktop command palette. Check `current(command)` before displaying a binding. It returns `null` if none is active. Call `release(command)` to clear it and cancel pending approval. An optional `{signal}` cancels a request and also releases the approved shortcut on abort.

The registration belongs to this page, account, workspace and command handler. Closing or reloading the page, changing account or workspace, removing the command, revoking the grant, a conflicting in-app assignment, stopping the extension or losing the desktop process releases it. A stopped or unresponsive page loses its registration after at most 45 seconds without renewing. Later presses are dropped while the command is still running.

A local workspace works offline. Cloud registration and each invocation require current read and sync access. A disconnect or changed membership ends the assignment. Reconnect and request fresh approval. Commands must check any additional permissions needed for their work. The host never queues offline key presses or forwards raw keyboard events.
