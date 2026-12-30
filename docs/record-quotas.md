# Shared record quotas

Check `ctx.env.supports("record-quotas")` and request `records.read`. An online workspace with an approved, prepared type can request `ctx.records.quotas(ws, type)`. Local workspaces and clients without a compatible service return `unavailable`. A temporary disconnection can return `offline`. Quota inspection does not consume a page.

```ts
import type { PluginContext, RecordQuota, Workspace } from "@hashieh-ext/api";

export async function inspect(ctx: PluginContext, ws: Workspace, type: string) {
  if (!ctx.env.supports("record-quotas")) return;
  const { limits, usage, resetsAt } = await ctx.records.quotas(ws, type);
  return { limits, usage, reset: new Date(resetsAt) };
}

export async function allocate(ctx: PluginContext, ws: Workspace, changes: RecordQuota) {
  const grant = await ctx.records.policy(ws);
  if (!grant) return;
  return ctx.records.authorize(ws, {
    expected: grant.policyVersion,
    policy: { ...grant.policy, limits: { ...grant.policy.limits, ...changes } },
  });
}
```

The second function requires `records.authorize`, administrator access and a fresh native approval. Changing the policy invalidates earlier reviews and durable authorizations. Preserve every unrelated restriction and role binding. Inspect and replace any affected [worker schedules](./record-jobs.md).

## Units and defaults

| Policy key | Default | Scope |
| --- | ---: | --- |
| `rows` | 10,000 | Live records per type |
| `rowBytes` | 67,108,864 | PostgreSQL JSON text bytes of stored values per type |
| `files` | 512 | Attached files and unexpired staged uploads per type |
| `fileBytes` | 67,108,864 | File content bytes per type |
| `pageSize` | 50 | Maximum rows and paged dimension groups per request |
| `schedules` | 32 | Active and paused schedules per extension |
| `jobsPerDay` | 2,048 | Admitted occurrences per extension |
| `attemptsPerDay` | `null` | Worker claims per extension |
| `queriesPerDay` | `null` | Query requests per extension |

Each allocation belongs to one workspace and extension. All accounts share it. The existing per-file 2 MiB limit, workspace-wide limit of 128 live schedules, 2,048 retained schedules and 2,048 occurrences per UTC day still apply. The effective limits report the extension allocation. A separate workspace limit or an individual job's attempt cap can stop work earlier. `null` means no additional daily cap.

A workspace administrator with administer, automate and unrestricted visibility for all relevant types receives `usage`. Its `rows`, `rowBytes`, `files` and `fileBytes` cover the requested type. `schedules`, `jobsToday`, `attemptsToday` and `queriesToday` span this extension across the workspace. Other readers receive only effective limits and the daily reset time. Do not treat omitted usage as zero.

## Configuration and recovery

Apply `20261230111500_extension_quota_days` before updating the realtime, API and worker processes. Back up the allocation policy and daily counts alongside the workspace records. Keep the table through a rollback and stop older handlers that cannot enforce the approved limits.

Server operators can set `AFFINE_RECORD_QUOTAS` to a JSON object such as `{"pageSize":25,"attemptsPerDay":400,"queriesPerDay":8000}`. Apply the same settings to every API, realtime and worker instance. Invalid settings prevent service initialization. Values are integers from zero through the default maximum, except page size starts at one and the two optional daily budgets permit up to 1,000,000. Administrators may allocate within those ceilings. Lower operator settings also constrain already approved policies.

Lowering an allocation never deletes existing content. Authorized deletions and size reductions remain available. A new record, a larger payload or a staged file must fit its corresponding budget. For a [mixed transaction](./record-transactions.md), live row and byte counts reflect the entire proposed change. An authorized replacement at capacity can use the space released by the deletion, while issued sequence numbers remain spent. A schema migration that would grow storage beyond the limit stops before publication. Review and remove unused records, clear obsolete attachments, wait for staged files to expire or request a new allocation.

Explicit page requests above the allocation return `limit`. The service reduces default page lengths and internal export pages automatically. Query usage includes authorized page attempts, grouped and historical queries, opening saved views, export pages and [offline cache](./record-offline.md) preparation. A historical series in one request consumes one query. Reading a prepared offline page or an individual record by ID does not consume another query.

Daily counters use UTC and survive policy replacement. Give a throttled client the report’s `resetsAt` epoch milliseconds and avoid tight retries. A due slot or source event waiting for budget can run after reset if it still qualifies. Existing expiry and missed-slot behavior stays in effect. A skipped slot counts once. A batch consumes one occurrence and each claimed chunk consumes an attempt. Retries, abandoned leases and claims later cancelled count toward the attempt allowance. Waiting for capacity consumes no claim.
