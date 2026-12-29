# Read the current workspace profile

Check `workspace-profile` in SDK 1.1.0 and declare `workspaces.profile`.
Only the open workspace is available. If this API is missing, display the
name from `ctx.workspaces.current` when available and leave changes to the
user in Settings.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function readProfile(ctx: PluginContext, ws: Workspace) {
  if (
    !ctx.env.supports("workspace-profile") ||
    !ctx.permissions.has("workspaces.profile")
  ) return;
  const profile = await ctx.workspaces.profile(ws, { includeIcon: true });
  return {
    name: profile.name,
    icon: profile.icon.status === "ready" ? profile.icon.png : undefined,
    canOpenSettings:
      profile.canEdit && ctx.permissions.has("settings.open"),
  };
}
```

By default the icon status is `absent` or `omitted`. Set `includeIcon` for a
rasterized PNG of at most 128 pixels on each side. If the stored avatar
cannot be read or decoded safely its status is `unavailable`. Use a placeholder
and release any temporary object URL you create when it is no longer visible.
The host withholds storage keys and the original file.

The result includes the user's role and whether this account owns the
workspace. Local workspaces have a device owner and no cloud settings.
Cloud reads require current membership, sync and settings read access.
The effective switches cover public sharing, URL previews, AI and document
embedding. A switch being on does not authorize an extension to use it.

## Request a change

Show a localized button when `canOpenSettings` is true. In its click handler
call `await ctx.workspaces.requestProfileSettings(ws)`. The host checks both
grants, current ownership and edit permission before opening native workspace
preferences. The `opened` status only reports that the panel opened.
The person edits their name or chooses an icon and saves in Settings.
Closing without saving a draft leaves the name unchanged. Read again after
the user returns. The extension cannot provide values or confirm a change.

## Read storage limits

Declare `storage.limits` separately. Use the same workspace handle for both
the signed-in account and this workspace's capacity on its server.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function capacity(ctx: PluginContext, ws: Workspace) {
  if (
    !ctx.env.supports("workspace-limits") ||
    !ctx.permissions.has("storage.limits")
  ) return;
  const { account, workspace } = await ctx.workspaces.storageLimits(ws);
  return {
    accountFree: account.remainingBytes,
    workspaceFree: workspace.remainingBytes,
    uploadLimit: workspace.readOnly
      ? 0
      : Math.min(workspace.remainingBytes, workspace.maxAttachmentBytes),
  };
}
```

Each capacity reports `capacityBytes`, `usedBytes`, `remainingBytes` and
`maxAttachmentBytes`. Remaining space never goes below zero. An account
and a workspace may use the same storage pool. Do not add them together.
`sharesOwnerCapacity` means the workspace uses its owner's quota. A member
may be reading their own account and a different owner's workspace.
Treat these values as a snapshot. Other uploads and actual upload permissions
can change whether a file can be saved.

These limits are independent of browser storage estimates, extension
storage and AI allowances. Local workspaces return `unavailable`. No
subscription name, billing identity, credential or AI quota is returned.

## Failure and lifetime

All three calls accept an optional `signal`. Local profile data is available
offline. Cloud calls require fresh responses. Incomplete sync or an open
dialog can report `busy`. A changed target or inconsistent storage sample
can report `stale`. Let the user retry with current data. An older server
without account-bound limits returns `unavailable`. Never use cached details
to approve an action. Clear any displayed information when access ends or
the workspace, user or installation changes.
