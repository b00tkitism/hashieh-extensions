# Scheduled record actions

Use `ctx.records.jobs` for operations that must run after every client closes.
AFFiNE stores the approved schedule in PostgreSQL. Its worker executes only
the built-in steps below. Extension JavaScript runs on the client and cannot
install a server callback, shell command, URL handler or custom worker.

## Prerequisites and authority

Use SDK 1.1.0, check `ctx.env.supports("record-jobs")`, and work in a connected
cloud workspace. The feature check describes the client. A local workspace
or an unavailable server operation returns `unavailable`. Register the
[record type](./structured-records.md) in synchronous `configure`, enroll its
exact release and policy, and prepare the type before scheduling.

A non-guest workspace administrator needs the enrolled `view`, `administer`
and `automate` actions. The owner sees their own schedules for the current
extension, workspace and type. Each step also requires current rights on its
records and fields. These server checks apply during review, on approval and
when the worker executes.

| Operation | Requested client grants |
| --- | --- |
| List schedules, inspect runs, pause, cancel or cancel a run | `records.read`, `records.manage`, `records.jobs` |
| Schedule, resume or retry | The three grants above and `records.write` |
| Copy fields from an earlier lookup | Also `records.share` |
| Queue a notification | Also `records.notify` |
| Queue a request to a managed connection | Also `records.export` and `records.connections` |

The last three rows apply when scheduling, resuming or retrying a plan that
uses those steps. The server independently requires the matching field-level
`share`, `notify` or `export` action and the destination's authorization.
Changing a permission on one device stops use of that client API. To stop
already approved work, cancel the schedule or revoke its server authority.

## Request a schedule

This example creates one reminder and queues a notification. Register the
same definition in every participating release. The activation code should
offer the action from a user-facing control after enrollment.

```ts
import type {
  ConfigureHost, PluginContext, RecordScheduleDraft, WorkspaceInfo,
} from "@hashieh-ext/api";

export function configure(host: ConfigureHost) {
  host.registerRecordType?.({
    type: "reminder",
    version: 1,
    fields: [{ key: "title", kind: "text", required: true }],
  });
}

export async function offerReminder(
  ctx: PluginContext, ws: WorkspaceInfo, signal: AbortSignal,
) {
  if (
    !ctx.env.supports("record-jobs") ||
    !ctx.env.supports("record-notifications")
  ) return "update-client";
  if (ws.kind !== "cloud" || !ws.open || ws.shared) return "open-workspace";
  const type = "reminder";
  await ctx.records.prepare(ws, type, { signal });
  const startAt = Date.now() + 60 * 60 * 1000;
  const draft: RecordScheduleDraft = {
    version: 1,
    startAt,
    expiresAt: startAt + 24 * 60 * 60 * 1000,
    timeZone: "Asia/Tehran",
    missed: "latest",
    attempts: 3,
    steps: [
      { kind: "create", values: { title: "Check the latest export" } },
      { kind: "notify", from: 0 },
    ],
  };
  const id = ctx.records.allocateId();
  return ctx.records.jobs.schedule(ws, { type, id, draft }, { signal });
}
```

A successful call returns a `RecordSchedule` with its ID, owner, state,
revision, creation time, next due time and expiry. A dismissed confirmation
returns the string `"cancelled"`. A successful cancellation returns a
schedule object with `state: "cancelled"`. Keep the proposed schedule ID to
reconcile a lost response. If ownership, policy, account or the reviewed
destination changes while a dialog is open, fetch fresh state and offer a
new review.

## Permitted steps

A version 1 draft holds 1–8 ordered steps and at most 32 KiB of serialized
JSON. All record IDs belong to one registered type. References to preceding
steps use zero-based indices. Include at least one write or delivery.

1. **Look up current values.** Use `lookup` with an ID and 1–16 distinct
   field keys. Up to eight `when` comparisons may check those fields for
   equality. A failed comparison skips the entire occurrence. Missing values
   compare equal to `null`. Visibility and automation rights apply before
   checking the condition. Attachment fields are excluded.
2. **Create or update records.** Supply `values` and optionally up to 16
   `map` entries of the form `{ from: 0, field: "title", into: "title" }`.
   Mappings copy a present, authorized lookup field into a distinct
   destination field. Each write supplies 1–32 fields after mapping.
   `update` also requires the current record ID and version. A repeating
   draft cannot update a fixed revision, and a one-time draft can update
   each record only once. Normal create/change rights, uniqueness,
   workflow, reference and related-record rules apply to the transaction.
3. **Queue effects.** A `notify` step identifies an earlier lookup or
   write with `from`. A `request` also names an approved
   [connection](./record-connections.md) ID and 1–16 field keys. For a lookup
   source, those keys must already be selected. A source supports one
   notification and one request per connection. The review identifies the
   actual service, account and origin. Renewing a connection changes its
   revision and requires a newly approved plan.

The worker commits all record writes, events, the transaction receipt and
queued effects together. The run can be complete while delivery is pending.
See [field-restricted delivery](./record-delivery.md) for subsequent authority
checks, delivery attempts and outcomes. Database deduplication alone cannot
guarantee that a remote recipient processes a message once.

## Time, limits and renewal

- Use integer UTC milliseconds for `startAt` and `expiresAt`. Expiry must be
  in the future, after the start, within 366 days of both the start and the
  current time. The server accepts a start up to one hour in the past.
- Omit `repeat` for one run. `{ minutes: 30 }` uses elapsed intervals of
  1–525,600 minutes. `"daily"` preserves the first run's local wall time in the
  supplied IANA zone. The worker skips nonexistent civil times and uses the
  first occurrence of an overlap, except for an explicit later initial
  instant.
- After downtime, `missed: "latest"` admits the most recent due slot.
  `"skip"` records that slot as skipped when it is at least one minute late.
  Earlier missed slots coalesce. A waiting or running occurrence holds the
  schedule until it resolves. The worker normally polls every ten seconds.
- A workspace may have 128 active or paused schedules, including up to 32
  per extension, and 2,048 schedules including retained history. Each
  workspace can admit 2,048 occurrences per UTC day. Completed job history
  and audit entries have a 90-day cleanup window.
- A schedule has no automatic renewal. Create a new reviewed schedule with
  a fresh ID before expiry and avoid overlapping occurrences. A changed
  enrollment, permission generation, package, schema or connection revision
  can invalidate the saved authorization. Recheck permissions and replace
  the plan explicitly. Resuming a paused schedule keeps its existing scope.

## Inspect, pause, cancel and retry

`list` and `runs` default to 16 entries. Use `first` from 1 to 32 and pass
`next` back as `after`. A schedule's `finished` state means no future slot
remains. Inspect its runs to see whether the last one completed. The
`history` of each run records attempts, abandoned claims, skips, failures,
cancellations and replays.

```ts
import type { PluginContext, RecordScheduleRef, Workspace } from "@hashieh-ext/api";

export async function reviewControl(
  ctx: PluginContext, ws: Workspace, id: string, signal: AbortSignal,
  action: "pause" | "resume" | "cancel" | "cancelRun" | "retry",
  runId?: string,
) {
  const jobs = ctx.records.jobs;
  const type = "reminder";
  const { schedule } = await jobs.runs(ws, { type, id }, { signal });
  const ref: RecordScheduleRef = { type, id, revision: schedule.revision };
  if (action === "cancelRun" || action === "retry") {
    if (!runId) throw new Error("Select the run first");
    return jobs[action](ws, ref, runId, { signal });
  }
  return jobs[action](ws, ref, { signal });
}
```

Every changing command needs a fresh host review. Pass the current schedule
revision, then use the returned revision for the next command. Use the job
ID from `runs` when choosing an individual run. A stale revision cannot
override another person's decision.

- `pause` stops future scheduling and cancels pending occurrences. `resume`
  revalidates the draft and applies the missed-run policy. `cancelRun`
  targets one waiting or running occurrence. `cancel` ends the schedule.
  A completed transaction remains committed. An abort signal can stop a
  review before dispatch. If a reply is lost after dispatch, inspect the
  schedule and runs before trying again.
- Set `attempts` to 1–5, including the first claim. A transient
  `unavailable` failure retries with exponential delay starting at 15 seconds.
  A worker that dies loses its claim after 45 seconds. The replacement uses
  the same job ID as its transaction retry key. A late or duplicate delivery
  cannot claim a second committed result.
- `retry` requires a failed run with reason `unavailable` or `abandoned`,
  a current, unpaused schedule and a fresh approval. At most two manual
  replays can each add one attempt. A run expires at the earlier of the
  schedule expiry or seven days after admission. Fix rule violations,
  permission loss or stale targets through a new review. They do not qualify
  for forced replay.

## Deployment and recovery

A combined server or the split worker role runs the queue. The API and sync
roles can accept client requests without processing jobs. Apply the record,
authorization, receipt, job, work-limit, connection and delivery migrations
before enabling these operations. Back up PostgreSQL consistently, including
`extension_schedules`, `extension_jobs`, `extension_job_days`,
`extension_job_audit`, `extension_job_effects`, enrollment, user permissions,
records, events, transaction receipts and delivery state. Keep connection
configuration in separately protected operator backups.

Before a restore or rollback, stop queue and delivery consumers. Restore
compatible database and application versions together. Check owner access,
active schedules, expiry, pending claims and receipts against the restored
records. Reconcile any already delivered messages with recipients before
allowing retries. A restore from an earlier snapshot can lose receipts for
external effects that have already happened. Resume processing only when
the worker supports the stored definitions and their current policies.

### Verify process recovery

The opt-in gateway test **clears its database**. Run it only on an exclusive
disposable Linux QA instance with no competing consumers. From
`packages/backend/server`, use the normal AVA test environment and TypeScript
loader. Supply the migrated test database through `DATABASE_URL` using the
reserved loopback target `127.0.0.1:28731/affine`. Keep credentials out of
command arguments.

```sh
NODE_ENV=test QA_DISPOSABLE=1 QA_SPLIT_JOB_RECOVERY=1 \
SERVER_FLAVOR=sync REDIS_SERVER_HOST=127.0.0.1 REDIS_SERVER_PORT=28732 \
yarn test src/__tests__/sync/gateway.spec.ts --match='split worker recovery*' --timeout=3m
```

The test disconnects all clients, then stops its first worker process inside
a real PostgreSQL transaction after staging a receipt. It waits for lease
expiry and launches a fresh worker with duplicate deliveries. It checks
one record, one event, one receipt, one audit entry, one queued effect,
the attempt history and a blocked revoked schedule. The test drives the
real worker directly with cron disabled. See the server checkout's
`src/__tests__/sync/job-recovery.md` for the process boundaries.
