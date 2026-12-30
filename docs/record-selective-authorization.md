# Which policy changes require a fresh decision?

Check `ctx.env.supports("record-selective-authorization")` on a connected client. Use the existing [approval](./record-approvals.md), [job](./record-jobs.md), [connection](./record-connections.md) and [delivery](./record-notifications.md) operations and their normal grants. No new permission or renewal shortcut is available to an extension.

A policy update can leave some server work authorized. For example, an administrator assigns an editor in the west scope. A schedule whose only input and output are in the east scope can run as planned, including a job a worker already claimed. Votes on a pending eastern move keep counting if the source, destination, participants, related records and applicable policy still match. A confirmation that was already on screen needs a new review. Read fresh record revisions after any policy change.

| Work | What the server compares |
| --- | --- |
| Scheduled jobs and batches | The owner and native role, involved types, explicit source rows, lookups, reference targets, batch rows and requested destinations. Dynamic triggers and mappings can span all accessible scopes. |
| Connections and automatic sends | The owner, approved type, provider consent and optional fixed `recordScope`. Without a boundary, a connection can depend on all accessible scopes. |
| Notifications | A fixed record or a subscription list selects those locations. A role or member selector can broaden delivery to other accessible records. |
| Approvals | The requester and every reviewer, the immutable draft, affected types, placement, both sides of transfers, related records, files, guards and role requirements. |

The server records dependencies when the user gives consent. Each policy update compares the immediately preceding revision under the enrollment lock. Relevant bindings, role actions, schema, restrictions, runtime rules and selectable IDs must remain valid. Renaming or reordering a choice preserves its ID. Retirement changes its meaning for new writes. A role removed and restored later cannot revive work that lost its authority in between. Changes to a user's native membership generation, release or enrollment still require fresh authorization.

The comparison is conservative. A plan with a dynamic target can depend on an entire type, as can a rule that examines a related row unavailable until execution. A restriction on an individual record in a different known scope does not interrupt work confined to your selected scopes. Restrictions on ancestors count throughout their inherited scope. An unresolved row or a type-wide restriction can require fresh consent even for one scheduled lookup. The server checks fixed record locations during review and again on use, including a child moved by its parent. All operations still check current grants, expiration, the relevant job or service revision, field visibility and resource limits.

## Limit an integration to one scope

Provision a separate connection ID for each boundary. In this example the operator allows incoming `zone` and `title` fields of the prepared `reading` type. The source must supply the required zone on every creation. An existing unscoped connection cannot be narrowed through renewal. Use a new operator profile and revoke the obsolete connection.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function connectEast(
  ctx: PluginContext, ws: Workspace, id: string, expiresAt: number,
) {
  if (!ctx.env.supports("record-selective-authorization")) return "update-client";
  const type = "reading";
  const connections = ctx.records.connections;
  const profile = (await connections.available(ws, type)).find(p => p.id === id);
  if (!profile || !["zone", "title"].every(key => profile.receive.includes(key)))
    return "choose-profile";
  return connections.change(ws, {type, step: {
    action: "link", id, recordScope: "east",
    receive: ["zone", "title"], send: [],
    expiresAt: Math.min(profile.expiresAt, expiresAt),
  }});
}
```

The native review shows this boundary. Incoming changes, conflict resolution and outgoing deliveries must remain inside it. A renewal must repeat the same scope. An event outside the boundary cannot advance the accepted sequence.

## Recovery

Re-read `approvals.get`, `jobs.runs`, `connections.list` or the delivery routes to find the current state. Preserve the user's draft separately. Ask for a new decision when work is invalidated or a connection requires renewal. Avoid automatic retries of external operations after uncertain delivery.

An administrator who explicitly reauthorizes the identical full policy and definitions starts a new authorization period for all work. A delegated scope edit cannot use this operation. Disable the enrollment to stop all access. Older servers and rows saved before dependency tracking can invalidate work on every policy revision. If a scope limit is mandatory, require feature support and a server that accepts the exact scoped request. Never fall back to a broader unscoped request.

Restore the authorization, grant audit, policy snapshots, approval proposals, schedules, routes, connections, file reservations and receipts from the same backup. Stop workers during the restore. Recheck membership and provider access before resuming execution.
