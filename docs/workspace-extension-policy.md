# Workspace extension policies

Workspace owners and administrators with membership management permission can open [Review access](publishing.md#review-access) from the command palette or mobile tools sheet and choose **Workspace extension policy**. In a development build, open **Settings → Plugins** instead. The official client applies those rules to the current cloud workspace. Local workspaces have no administrator policy.

Use `ctx.env.supports("workspace-extension-policy")` to check whether the client understands these rules. Availability of a particular workspace, version or permission is a separate decision. Extensions cannot use this feature to change the policy, request an administrator's credentials or approve a release on behalf of someone else.

## Review and apply rules

1. Choose **Edit policy**. Set **Other extensions** to **Allow** or **Restrict**. A new workspace allows extensions by default.
2. Use **Add rule** to enter an extension ID and choose a rule. The ID must be unique in the workspace policy. You can enter an ID even if the package is absent from the current catalog. A policy can contain up to 128 rules.
3. Leave the version empty to cover every version. To name one release, enter an exact semantic version. For example, `1.4.0` and `v1.4.0` identify the same version. Prerelease and build metadata are significant. Ranges and wildcards are invalid.
4. Choose **Review changes**. Check the workspace, server, account, current rules and proposed rules before choosing **Apply workspace policy**. Cancel returns to the draft. The review expires after two minutes. If someone else changed the policy, check the latest rules before starting a fresh edit.

| Rule | Every version | Exact version |
| --- | --- | --- |
| Allow | Permit the extension. | Permit this version and restrict every other version. |
| Recommend | Mark the extension as recommended and permit it. | Recommend and permit this version, restricting every other version. |
| Restrict | Prevent use in this workspace. | Prevent use of this version. Other versions follow the default. |

For a short list of permitted extensions, choose **Restrict** as the default and add explicit allow or recommendation rules. To exclude only one release of a package, use an exact restriction with **Allow** as the default.

A recommendation applies only when the package is available. The deployment supplies packages to everyone on supported clients. A workspace rule cannot add a package to a client, grant native access or authorize server records.

## While a workspace is open

The host checks cloud policy before delivering the workspace to an extension. A restriction stops the affected renderer or isolated program and any required dependents. It preserves saved decisions, settings and data. A previously active extension may need a reload when the restriction ends or you switch workspaces. Any new permissions still require review.

A server with per-account access events can refresh the member list without closing another person's active requests. For example, inviting a member leaves the administrator's workspace open. A change to your own role, an unscoped access change or a new policy pauses the workspace while the host checks access again. Older servers can trigger this check on every membership change. After a lost confirmation, inspect the current member list and pending invitations before asking again.

An extension that reads from another cloud workspace needs a live policy check there as well as a revocable note grant. Losing the source connection or its authorization ends that approval. Server record operations check policy alongside the authenticated account, package enrollment and native rights. An older client cannot use a restricted version for those operations on a policy-aware server.

The ordinary renderer runs as trusted code in the app. A package can already have been imported for synchronous global schema and service setup before the workspace is known. Policy controls the host's workspace access and extension lifecycle. It cannot remove already imported code from JavaScript memory or retroactively make an in-page package isolated. Use the isolated execution tier for the narrower operation set it supports.

## Published notes

A public link opens a separate, read-only view of the published content. Even for a signed-in reader, this view has no member session with the publishing workspace. A compatible renderer in the reader's client can display a custom block. Other readers see its fallback text. A published view cannot change the note, manage policy, enable another extension or serve as the source or destination of a cross-workspace grant.

When `ctx.env.shared` is true, render from the published note. Reads of the workspace file cache, local collections and synced workspace values fail with `permission_denied`. User storage is `unavailable`. Workspace schedules pause, and `ctx.tasks.exclusive` rejects workspace locks with `permission_denied`. This applies even when the reader has opened the same workspace as a member on this device.

The host does not request the workspace's private rules from a public link. Opening a published note establishes no offline approval for that workspace. When the member workspace opens, the host checks its rules again before exposing workspace data.

## Connection and recovery

- A verified older server shows that policies are unsupported. The client preserves package and permission checks. That workspace cannot accept policy changes or supply cross-workspace note grants.
- The client records whether a server and account last verified this workspace as unrestricted. The marker contains no extension list or policy text. On a connection failure, a previously unrestricted workspace can continue using approved extensions offline. Manual package changes in a development build require reconnection. Remote actions still require live authorization.
- An unverified workspace, a previously restricted policy, a pending policy change or a server that loses previously reported policy support pauses extension access until the client can check again. A timeout alone cannot establish that the server is old.
- The app rechecks after reconnection. Use **Check again** to retry sooner. Policy changes are never queued offline. If confirmation failed after sending the change, inspect the current policy before retrying. The server checks the authenticated account, connection, permissions, policy revision and exact proposal on each submission.
