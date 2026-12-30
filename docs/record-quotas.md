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

The second function requires `records.authorize`, administrator access and fresh approval. Preserve every unrelated restriction and role binding. Review any affected [worker schedules](./record-jobs.md). A new policy can invalidate a pending review.

## Units and bounds

| Policy key | Default | Maximum | Scope |
| --- | ---: | ---: | --- |
| `rows` | 10,000 | 50,000 | Live records per type |
| `rowBytes` | 67,108,864 | 268,435,456 | PostgreSQL JSON text bytes of stored values per type |
| `files` | 512 | 512 | Attached files and unexpired staged uploads per type |
| `fileBytes` | 67,108,864 | 67,108,864 | File content bytes per type |
| `fileSize` | 2,097,152 | 8,388,608 | Raw bytes in one attachment |
| `pageSize` | 50 | 50 | Rows and paged dimension groups per request |
| `schedules` | 32 | 256 | Active and paused schedules per extension |
| `jobsPerDay` | 2,048 | 8,192 | Admitted occurrences per extension |
| `attemptsPerDay` | `null` | 1,000,000 | Worker claims per extension |
| `queriesPerDay` | `null` | 1,000,000 | Query requests per extension |
| `scopes` | 64 | 512 | Named scopes per extension |
| `bindingsPerScope` | 128 | 1,024 | Bindings in one scope |
| `scopeBindings` | 256 | 4,096 | Total bindings across scopes |
| `historyDays` | 30 | 90 | [Record evidence](./record-history.md) in whole 24-hour days |

These allocations belong to one workspace and extension. All accounts share them. Use whole numbers starting at zero, except `pageSize` and `historyDays` start at one. A zero capacity stops new consumption. A daily `null` in a report means no additional daily cap. Omit that key from the policy to inherit the operator limit.

Three settings belong only to the operator. `workspaceSchedules` covers active and paused schedules across all extensions in one workspace, default 128 and maximum 512. `workspaceJobsPerDay` covers their combined daily occurrences, default 2,048 and maximum 8,192. Each workspace still has a ceiling of 2,048 schedules including retained history. `historyMinDays` sets the lower bound for evidence retention, from 1 to 30. The operator's `historyDays` sets the upper bound. The lower bound cannot exceed the upper bound. Reports include both as `historyMinDays` and `historyMaxDays`.

A workspace administrator with `administer`, `automate` and unrestricted visibility for all relevant types receives `usage`. Its `rows`, `rowBytes`, `files` and `fileBytes` cover the requested type. `schedules`, `jobsToday`, `attemptsToday` and `queriesToday` span this extension across the workspace. `scopes` and `scopeBindings` are totals. `bindingsPerScope` is the peak membership count in any one scope. History also requires `records.history` and unrestricted history rights. Treat omitted usage as private.

## Configuration and recovery

Follow the [complete upgrade and rollback procedure](./record-followup.md#rollout-and-older-clients). Preserve policies, usage counters, record contents and queued work in the same backup. A previous server may reject a newer policy or response. Stop affected work until compatible clients and services are available. Never truncate records, assignments or file contents to satisfy a previous limit.

Server operators can set `AFFINE_RECORD_QUOTAS` to a JSON object such as the following.

```json
{
  "rows": 12000,
  "rowBytes": 100663296,
  "fileSize": 4194304,
  "schedules": 160,
  "workspaceSchedules": 180,
  "jobsPerDay": 4096,
  "workspaceJobsPerDay": 5000,
  "historyMinDays": 7,
  "historyDays": 60
}
```

Use the same settings on every API, realtime and worker instance. To change retention bounds, stop all old instances first, then restart all roles under the new configuration. The first instance records the change in the database and preserves expired cutoffs before serving requests. Invalid settings prevent service initialization. A larger installation allowance takes effect for policies that omit the corresponding key. History stays at 30 days within operator bounds until an administrator selects another period. A reviewed allocation can narrow the effective limits. If the operator later lowers a ceiling, the service clamps existing allocations. The original stored policy remains available for review and cleanup.

Check `record-capacity` for larger shared types, `record-file-limits` for single-file limits, `record-schedule-capacity` for larger queues, `record-scope-limits` for membership limits and `record-retention` for retention details. All use `ctx.records.quotas`. The host asks for the expanded report explicitly. Prior clients get their previous report shape for representable limits or a `limit` response if the allocation exceeds that format. On an incompatible server, stop the operation and keep local drafts. Never infer a raised limit from the installed client.

Lowering a storage allocation preserves existing rows, files and memberships. Authorized deletions and size reductions remain available. A new record, a larger payload or a staged file must fit its corresponding budget. For a [mixed transaction](./record-transactions.md), live row and byte counts reflect the entire proposed change. An authorized replacement at capacity can use the space released by the deletion, while issued sequence numbers remain spent. A schema migration that would grow storage beyond the limit stops before publication. Review and remove unused records, clear obsolete attachments, wait for staged files to expire or request a new allocation. Shorter evidence retention can permanently remove history and needs separate consideration.

Explicit page requests above the allocation return `limit`. The service reduces default page lengths and internal export pages automatically. Query usage includes authorized page attempts, grouped and historical queries, opening saved views, export pages and [offline cache](./record-offline.md) preparation. A historical series in one request consumes one query. Reading a prepared offline page or an individual record by ID does not consume another query.

Daily counters use UTC and survive policy replacement. Give a throttled client the report’s `resetsAt` epoch milliseconds and avoid tight retries. A due slot or source event waiting for budget can run after reset if it still qualifies. Existing expiry and missed-slot behavior stays in effect. A skipped slot counts once. A batch consumes one occurrence and each claimed chunk consumes an attempt. Retries, abandoned leases and claims later cancelled count toward the attempt allowance. Waiting for capacity consumes no claim.
