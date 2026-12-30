# Record history and live queries

Use `ctx.env.supports("record-history")` for replay and `ctx.env.supports("record-subscriptions")` for live updates. Start with a [prepared record collection](./structured-records.md). Use one workspace and its authorized release throughout. Feature checks describe the client. A local workspace can watch a simple ID-ordered page. History, record subscriptions and advanced queries need a connected server. Keep an existing checkpoint when the server is offline, unavailable or too old.

## Read and resume

History needs the `records.read` and `records.history` permissions, and a workspace role with both `view` and `history`. A read grant alone cannot disclose earlier values. Each page rechecks the current native account, workspace membership, release, administrator policy, schema, role, record, field and target permissions. History includes authorized deleted records within the retention period for unscoped types. A deleted scoped row loses its access path. For totals and retained snapshots see [historical queries](./record-expressions.md#ask-about-a-past-state). Apply restrictive grants to their IDs for as long as history is retained.

```ts
import type {
  PluginContext, RecordEvent, Workspace,
} from "@hashieh-ext/api";

export async function replay(
  ctx: PluginContext, ws: Workspace, id: string, after?: string,
  signal?: AbortSignal,
) {
  if (!ctx.env.supports("record-history")) return "update-client";
  const page = await ctx.records.history(ws, "entry", {
    id, first: 6, after,
  }, { signal });
  if (page.status === "gap") return "reload-current-data";
  return page;
}

export function follow(
  ctx: PluginContext, ws: Workspace, id: string, after: string,
  apply: (event: RecordEvent) => Promise<void>,
  acknowledge: (cursor: string) => Promise<void>,
) {
  if (!ctx.env.supports("record-subscriptions")) return null;
  const subscription = ctx.records.subscribe(ws, "entry", { id, after },
    async page => {
      for (const event of page.events) await apply(event);
      await acknowledge(page.cursor);
    });
  return subscription;
}
```

Omit `id` to follow all readable rows of a type. Omit `after` from `history` to start with the oldest retained event. Request 1–16 events, default 8, with a 256 KiB page budget. Follow `more` even on a short page. `tail: true` alone or with `id` captures the current position without returning values. Capture it **before** reading a fresh snapshot and reconcile replay by event ID. The stream and an independent snapshot can overlap.

Each event supplies a UUID, stable object ID, operation ID, actor, time in UTC milliseconds, action, optional synchronization origin and the permitted before and after values. A creation has no prior value. A deletion has no new value. The two sides can omit fields independently. A missing field is never permission to erase it. Read the current record before editing. Historical versions cannot be used for writes.

Keep the cursor under the same account, workspace, extension, schema and object selection. Never parse it or sort by timestamps. A missing event, changed scope or authorization generation can return `gap`. Discard old results and establish a new authorized snapshot. A confirmed denial or expired role ends access. Clear local displays, stop downstream work and require a new grant before resuming.

## Watch a page

```ts
import type { PluginContext, RecordQueryChange, Workspace } from "@hashieh-ext/api";

export function watch(
  ctx: PluginContext, ws: Workspace,
  render: (change: RecordQueryChange) => void,
) {
  if (!ctx.env.supports("record-subscriptions")) return null;
  return ctx.records.watchQuery(ws, "entry", { first: 20 }, render);
}
```

Live queries only need `records.read` and `view`. The callback receives the current ordered first page with totals and requested groups, plus IDs of changed and removed rows. Use the supplied order even if a row only moved. A removed row may have left the window. Never infer deletion or show any cached contents for an absent ID. Reopen the watch to change the audience or filters. On resume, replace the page with the first refreshed result. The query snapshot and event cursor are distinct.

## Lifetime and failure

* A new record subscription without `after` establishes a starting position on its first successful server check. To cover writes before that check, supply a previously captured cursor. Read the handle's `cursor` for the last acknowledged page. No page is acknowledged until the listener completes. Deduplicate by event ID if a listener stops after applying only part of a page.
* `mute(true)` suppresses new callbacks. `mute(false)` resumes from the acknowledged position. A callback already running can finish. `dispose()` and an optional abort signal unsubscribe. `closed` resolves to the termination reason. A listener rejection ends the subscription with `failed`.
* The host allows eight simultaneous subscriptions per running extension. Checks run serially, usually every two seconds, or every fifteen seconds in hidden pages. A connected query first checks a lightweight marker. A nested query also rechecks links because a related type can change independently of the primary type. The server sends no record payload through the policy invalidation channel.
* Session changes, membership or policy invalidations, expiry, lost grants or disconnects stop active delivery. Every check obtains fresh authority. Stop retaining prior values on an access change. Code in an ordinary in-page extension remains trusted to handle data already seen. A host cannot erase copies retained by extension code.

## Review retention

Check `record-retention` and call [`ctx.records.quotas`](./record-quotas.md) with `records.read`. The effective `limits.historyDays` applies to the whole extension in this workspace. The service defaults to 30 days within the operator's `historyMinDays` and `historyMaxDays`. Raising the ceiling alone leaves the default in place.

With `records.history` and unrestricted server history rights, authorized administrators can see `history.earliestAt`, the earliest known snapshot boundary in epoch milliseconds, and `history.gaps`, excluded intervals before their listed timestamps. `expired` means outside the accessible window. `missing` means the retained proof is incomplete or predates the type. The snapshot operation still verifies history and schema continuity for the exact authorized query. `events` and `bytes` estimate the retained event count and PostgreSQL snapshot payload storage for this type. `shortening` estimates what would age out at each shorter allowed period. A missing report indicates restricted access. Deleted scoped rows with no current visibility stay hidden.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function choosePeriod(
  ctx: PluginContext, ws: Workspace, type: string, days: number,
) {
  if (!ctx.env.supports("record-retention")) return "update-client";
  const { limits, history } = await ctx.records.quotas(ws, type);
  if (!Number.isInteger(days) || days < limits.historyMinDays ||
      days > limits.historyMaxDays) return "outside-policy";
  const estimate = history?.shortening.find(item => item.days === days);
  const grant = await ctx.records.policy(ws);
  if (!grant) return "missing-policy";
  return {
    estimate,
    review: () => ctx.records.authorize(ws, {
      expected: grant.policyVersion,
      policy: { ...grant.policy, limits: { ...grant.policy.limits, historyDays: days } },
    }),
  };
}
```

Policy changes require `records.authorize`, native administrator rights and a fresh review. Shortening shows the old and new period, with an extension-wide removal estimate where current rights allow it. Estimates can change before approval. The service enforces the new cutoff immediately. The worker retires expired evidence in locked batches. Active snapshot readers, pending jobs and a bounded replay can delay physical deletion. Expired evidence remains inaccessible even during that delay. An older trigger run can end with `stale`.

Re-extending retention preserves the previous cutoff. New writes accumulate history from that point forward. On restore, keep the per-type retention floor alongside the original events, audit proofs and policies. Restoring an older backup can restore an older policy. Reapply later deletions, redactions and the latest retention floor before reopening access. Shortening retention does not change delivery, receipt or audit deadlines.

## Operations

After [transaction setup](./record-transactions.md), follow the [complete upgrade and rollback procedure](./record-followup.md#rollout-and-older-clients). The existing worker role or combined server performs cleanup. Existing types start with at most the previous 30 days of evidence. The worker retires expired entries in batches, keeps audit metadata for 90 days and removes receipts after 31 days. The standard write allowance is 50,000 changed rows per namespace across today and the previous 30 UTC dates. Check [the write budget](./record-quotas.md) for a lower allocation or a raised ceiling of up to 1,000,000. Read-only operations, cancelled reviews, no-ops and failed transactions do not consume this budget.

For an operator change to `historyMinDays` or `historyDays`, stop every old server and worker, then start the services with matching settings. The first startup under those bounds advances the cutoff of each affected type. This prevents a later increase from reopening expired events even if the worker has been offline or a replay has delayed physical removal.

Back up `extension_record_retention_bounds`, all type floors, the record data, enrollment, event log, audit, retry ledger, budgets and queued work as one database snapshot. For rollback stop writes and delivery, keep the additional tables intact and restore compatible servers and clients before resuming. Never reissue a delivery merely because an older snapshot was restored. Reconcile pending work against previously acknowledged operations.
