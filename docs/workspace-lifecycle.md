# Choose, create and switch workspaces

Check `ctx.env.supports("workspace-lifecycle")` and the relevant grant
before offering a command. These requests need a normal open workspace
and its app router. Published pages cannot use them.

| Action                                     | Required grant      | Effect                                                                                    |
| ------------------------------------------ | ------------------- | ----------------------------------------------------------------------------------------- |
| `ctx.workspaces.choose(options?)`          | `workspaces.open`   | Show a searchable host picker. Return the selected metadata or `null`.                    |
| `ctx.workspaces.requestCreate(options?)`   | `workspaces.create` | Ask the user to name and approve an empty workspace. Return the new metadata or `null`.   |
| `ctx.workspaces.requestOpen(id, options?)` | `workspaces.open`   | Ask the user to switch. Return a status for the current page or the requested navigation. |

A choice contains `id`, `kind` (`"local"` or `"cloud"`) and an optional
`name`. Choosing or creating a workspace leaves the current one open. Only
the active workspace has document and storage access. Each feature still
requires its own grants. Treat names as display text and use the exact ID
when requesting a switch.

## Open a workspace

Call this from a user action.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function chooseDestination(
  ctx: PluginContext,
  signal: AbortSignal,
) {
  if (
    !ctx.env.supports("workspace-lifecycle") ||
    !ctx.permissions.has("workspaces.open")
  )
    return;
  const choice = await ctx.workspaces.choose({ signal });
  if (!choice) return;
  return ctx.workspaces.requestOpen(choice.id, { signal });
}
```

The host shows the current workspace, the destination and the requesting
extension. `current` means the target is already open. `cancelled` means
the user declined. `opening` means the app router accepted the request
for navigation. Wait for the matching `onDidOpen` event before accessing
the destination. Register the listener before starting navigation so that
an immediate switch is observed. Use `onDidClose` to stop work in the old
workspace. Reacquire document handles in the new workspace.

The app uses All Docs on desktop and Home on mobile. Workspace IDs must
match one entry in the native workspace list. A caller cannot supply a
server, route, account or sign-in credentials. If multiple servers have
workspaces with the same ID, select a different workspace through the app.

## Create an empty workspace

```ts
import type { PluginContext } from "@hashieh-ext/api";

export async function askForWorkspace(ctx: PluginContext, signal: AbortSignal) {
  if (
    !ctx.env.supports("workspace-lifecycle") ||
    !ctx.permissions.has("workspaces.create")
  )
    return;
  const result = await ctx.workspaces.requestCreate({ signal });
  return result?.id;
}
```

The user types a name of 1–64 characters and chooses a destination.
The host displays a final review of the name and destination, including
the account and server for cloud storage. Only enabled local storage and
signed-in cloud accounts are offered. The cloud name will sync to the
chosen server. Extensions receive no session or server credentials.
Cloud creation checks the signed-in identity and available storage, then
uses the app's workspace provider. A failed cloud request never falls
back to creating a local workspace.

The native workspace list may update after creation returns. Use
`onDidChange` and `list()` to observe it. To switch later, request
`workspaces.open` separately and let the user approve that action.

## Cancellation and failures

Pass `{ signal }` to cancel an open picker or pending request. Closing a
dialog declines the action. Revoking the grant, leaving the workspace,
changing accounts or stopping the extension also ends a pending request.
The host limits reviews to two minutes and access checks to ten seconds.

Once creation starts, the native provider can finish even if the caller
stops waiting. An interrupted or timed-out request may have created the
workspace. Check the native list and ask the user before trying again.
Switching follows native navigation history.

- `busy` can mean another workspace request is running or changes need
  saving before the user leaves.
- `unavailable` can mean another dialog is open, a destination is
  unsupported or the app is still loading.
- `not_found` or `stale` means the selection is missing or changed.
  Refresh the list and offer a fresh choice.
- `permission_denied` can mean a missing grant or insufficient cloud
  rights. Choosing or opening a cloud destination requires current
  workspace read and sync access. A disconnected server can yield
  `offline` or `timeout`. A full account can yield `quota`.
