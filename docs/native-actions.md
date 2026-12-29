# Native actions

Use `ctx.nativeActions` for operating-system controls that belong to an
active workspace. Check `ctx.env.supports("native-actions")`, declare the
grants you need, then call `availability()`. It returns five booleans for
the current platform, host and grants. A platform may still decline a
specific request, for example when a desktop launcher cannot show a badge.

| Availability field | Desktop app                         | Android app         | Required grant   |
| ------------------ | ----------------------------------- | ------------------- | ---------------- |
| `tray`             | With the tray enabled               | Unavailable         | `native.actions` |
| `badge`            | Supported macOS and Linux launchers | Unavailable         | `native.actions` |
| `deepLink`         | Yes                                 | Yes                 | `native.actions` |
| `shortcut`         | Unavailable                         | Supported launchers | `native.actions` |
| `sharedFile`       | Unavailable                         | One shared file     | `files.shared`   |

Web, mobile web and iOS return all fields as false. Unsupported requests
reject with `unavailable`. Keyboard shortcuts on desktop use the separate
[system shortcuts](system-shortcuts.md) API.

## Offer an app command

Register an application command before requesting a control. The host
checks ownership, displays the command name and ID, and asks for approval.
Only the exact handler under review can receive future activations. An
editor-only command needs a surface with an editor target instead.

```ts
import type {
  NativeActionKind,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export async function offerCommand(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  commandId: string,
  kind: NativeActionKind,
  signal: AbortSignal,
) {
  if (
    !ctx.env.supports("native-actions") ||
    !ctx.permissions.has("native.actions")
  )
    return;
  const actions = ctx.nativeActions;
  if (!(await actions.availability())[kind]) return;
  const handle = await actions.requestAction(ws, { kind, commandId, signal });
  if (!handle) return;
  ctx.subscriptions.push(handle);
  return handle.url;
}
```

A tray click runs the approved command. An Android launcher shortcut
or deep link asks the user again on every launch. The command receives
no arguments from the OS. Use the exact `url` returned for a deep link.
Adding a query, fragment or extra path makes the address ineligible.
No other kind of control returns a URL. A link can only reach an active
registration. A cold launch, disabled extension or closed workspace cannot
queue a command for later execution. Repeated activations while a command
or its confirmation is pending are ignored.

## Display a count

Call `requestBadge(ws, count, { signal })` with an integer from 1 to 99.
The person reviews the count before it appears. The host leaves an existing
badge in place and reports `conflict`. Call `handle.dispose()` to release
your badge before requesting a different count. Use a count that the
person is comfortable displaying outside the app.

## Receive an Android share

The user first shares one file with BetterAFFiNE through the Android share
sheet. Call `requestSharedFile` from a visible import command. The host
displays the file name, MIME type and size before reading the content.

```ts
import type { PluginContext, WorkspaceInfo } from "@hashieh-ext/api";

export async function receiveText(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  signal: AbortSignal,
) {
  if (
    !ctx.env.supports("native-actions") ||
    !ctx.permissions.has("files.shared") ||
    !(await ctx.nativeActions.availability()).sharedFile
  )
    return;
  const file = await ctx.nativeActions.requestSharedFile(ws, { signal });
  if (!file || file.type !== "text/plain") return;
  return file.text();
}
```

Only one pending Android stream is retained, for up to two minutes.
The provider must grant temporary read access to a content URI and
supply a name and a known size of at most 4 MiB. A newer share replaces
the older one. A consumed share cannot be replayed. A declined request
leaves the pending share available for a fresh review until expiry.
The extension receives a standard `File`. It never receives the original
URI, a path or a lasting permission. Treat the declared type and file
contents as untrusted. Storing or importing the result requires the grants
for that separate action.

## Lifetime and failure

A declined request returns `null`. Receiving a file also returns `null`
when there is no pending share. An aborted request rejects. Registered
handles expose `signal` and `dispose()`. Aborting the original signal,
changing account or workspace, removing the command, losing permission or
stopping the extension releases the control. Disabling the tray releases
tray commands. A renderer that stops responding loses its registrations.

The host limits each extension to four active controls, including badges.
A duplicate control can report `conflict` and platform limits can report
`limit`. A simultaneous review can report `busy`. A changed selection or
expired authorization requires a fresh request. Local actions can work
offline. Cloud workspaces require current read and sync access before
approval and activation, and release controls on disconnection. No action
is synchronized to another device.
