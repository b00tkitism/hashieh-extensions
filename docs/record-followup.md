# Record platform follow-up

These additions build on the [shared record capabilities](./record-platform.md). Use SDK 1.1.0. Register schemas synchronously in `configure()`. Declare essential features in the manifest and check optional ones with `ctx.env.supports(name)`. An available API still requires the relevant grants, a compatible server, current workspace policy and access to each record. Only native device capabilities depend on the platform.

The table uses methods relative to `ctx.records`. Start with `records.read`. Request only the additional grants used by each operation. Each linked guide describes its prerequisites and includes examples.

| ID | Client feature | Operation | Additional permissions and limits |
| --- | --- | --- | --- |
| [Y01](./record-scopes.md) | `record-delegates` | `scopeMembers`, `updateScope` | `records.authorize` and a matching current delegation or administrator role. Submit against the reviewed revision. |
| [Y02](./record-scopes.md) | `record-choices` | `choiceValues`, `updateScope` | `records.authorize` for policy edits. Store stable IDs. Retired IDs cannot be reissued. |
| [Y03](./record-approvals.md) | `record-expanded-guards` | `approvals.submit`, `approvals.get`, `approvals.decide` | `records.approve` and `members.read` for every approval operation. Add `records.write` to submit or revise proposals. Add `records.share` to link or `records.files.write` to change files. |
| [Y04](./record-jobs.md) | `record-job-chains` | `jobs.schedule`, `jobs.runs`, `jobs.cancelChain` | `records.manage`, `records.jobs`, `records.history`, plus `records.write` to schedule and grants for the selected actions. Both triggers opt in. |
| [Y05](./record-history.md) | `record-retention` | `quotas`, `authorize`, `asOf` | `records.history` for evidence. `records.authorize` for policy changes. Longer windows cannot recover expired events. |
| [Y06](./record-quotas.md) | `record-scope-limits` | `quotas`, `scopeMembers`, `updateScope` | `records.authorize` for administration. Check scope, per-scope and total binding limits independently. |
| [Y07](./record-offline.md) | `record-persistent-cache` | `cacheSupport`, `cache`, `restoreCache`, `forgetCache` | `records.offline`, approved fields, device consent and protected storage. Drafts also require `records.drafts` and `records.write`. |
| [Y08](./record-scopes.md) | `record-counter-visibility` | `get`, `query`, `watchQuery` | `records.authorize` for the counter policy. The issuing scope controls visibility. The next number stays private. |
| [Y09](./record-quotas.md) | `record-capacity` | `quotas`, `query`, `commit` | `records.write` to commit, plus `records.delete`, `records.files.write` or `records.share` for the corresponding operations. Check both row count and value bytes. Page results even at raised limits. |
| [Y10](./record-selective-authorization.md) | `record-selective-authorization` | `approvals`, `jobs`, `connections`, `delivery` | Keep each service's grants. Connection consent requires `records.manage` and `records.connections`, plus direction-specific grants. |
| [Y11](./record-quotas.md) | `record-schedule-capacity` | `quotas`, `jobs.schedule` | `records.jobs`, `records.manage` and `records.write` to schedule. Check both extension and workspace budgets. |
| [Y12](./record-delivery.md) | `record-native-push` | `delivery.push` | `records.notify`, supported Android or Linux client, user permission and configured provider. Enable each follow separately. |
| [Y13](./record-quotas.md) | `record-file-limits` | `quotas`, `stageAttachment`, `readAttachment` | `records.files.write` and `records.write` for staging, `records.files.read` for content. Staged bytes count toward aggregate limits. |

## Check before offering a device feature

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function nativeDelivery(ctx: PluginContext, ws: Workspace, type: string) {
  if (!ctx.env.supports("record-native-push") ||
      !ctx.env.compatibility(["record-native-push"]).supported ||
      !ctx.permissions.has("records.notify"))
    return "inbox-only";
  const state = await ctx.records.delivery.push(ws, type, {action: "status"});
  if (state === "cancelled" || !state.native || !state.supported || state.transport !== "configured")
    return "inbox-only";
  if (state.permission === "denied" || state.permission === "unsupported")
    return "inbox-only";
  return state.enabled ? "enabled" : "offer-consent";
}
```

Review the [native notification setup](./record-notifications.md#native-background-push) before enabling delivery. Check `cacheSupport` before offering persistent storage. Web and mobile web keep session-only access. Device consent for storage is separate from notification permission. A device that is offline cannot discover remote revocation until it reconnects.

## Rollout and older clients

Stop writes, deliveries and workers. Take a consistent backup of the database and the private object store. Preserve operator configuration separately. Apply the **complete migration set through `20261230210000_extension_objects`** before restarting any service. This brings the server to 170 migrations, two more than the previous 168. Keep the private blob provider accessible to the application and cleanup worker. Start matching API, sync and worker versions with identical operator limits. Check access, outstanding approvals, queued work and delivery registrations before resuming activity.

To roll back, keep writes and workers stopped. Restore the pre-upgrade database and private objects into an isolated environment with matching binaries and settings. Reconcile later changes, deletions, revocations and external deliveries before switching traffic. Keep the upgraded database intact for reconciliation. Avoid mixing schema or worker revisions on the same queue.

Existing installations keep their limits and defaults unless changed by an operator or administrator. Older clients can prepare, create and read records using unchanged contracts. Strict readers may reject unfamiliar policy options, query totals beyond 10,000, files over 2 MiB, expanded approval effects, chain metadata or scoped connections. Upgrade clients before raising limits or adopting new response shapes. Leave unavailable controls disabled and request an update. A server may also return `version`, `unavailable`, `limit`, `permission_denied` or `stale`. Never transform an unsupported protected operation into an unguarded write or expand its scope.

The opt-in test consumers for [scope management](../test/fixtures/record-scope-followup.ts) and [approval and automation](../test/fixtures/record-review-followup.ts) exercise unrelated schemas using only the public SDK. They are excluded from deployment catalogs.
