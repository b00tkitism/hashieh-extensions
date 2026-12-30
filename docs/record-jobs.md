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
| List schedules, preview dates, inspect runs, pause, cancel or cancel a run | `records.read`, `records.manage`, `records.jobs` |
| Schedule, submit a batch, resume, replay or retry | The three grants above and `records.write` |
| Start, resume, replay or retry a trigger, inspect its runs or cancel a chain | Also `records.history` |
| Copy fields from an earlier lookup or event | Also `records.share` |
| Queue a notification | Also `records.notify` |
| Queue a request to a managed connection | Also `records.export` and `records.connections` |

The last three rows apply when scheduling, resuming, replaying or retrying a plan that
uses those steps. The server independently requires the matching field-level
`share`, `notify` or `export` action and the destination's authorization.
Changing a permission on one device stops use of that client API. To stop
already approved work, cancel the schedule or revoke its server authority.

With [selective authorization](./record-selective-authorization.md), a change
outside the schedule's dependencies can preserve approved work. A fixed
lookup or subscription remains bound to its reviewed location. Recheck the
current state after a move, grant change or policy edit. A trigger without
a fixed input can depend on all accessible scopes of that type.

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
   [connection](./record-connections.md) ID and 1–16 field keys. Use an ordinary
   connection for scheduled requests. [Synchronization](./record-reconciliation.md)
   requires a delivery rule tied to record revisions. For a lookup source,
   those keys must already be selected. A source supports one
   notification and one request per connection. The review identifies the
   actual service, account and origin. Renewing a connection changes its
   revision and requires a newly approved plan.

The worker commits all record writes, events, the transaction receipt and
queued effects together. The run can be complete while delivery is pending.
See [field-restricted delivery](./record-delivery.md) for subsequent authority
checks, delivery attempts and outcomes. Database deduplication alone cannot
guarantee that a remote recipient processes a message once.

## Changes as inputs

With `record-triggers`, a draft can watch a type or one `record` ID. The
server stores each committed event and its position with the mutation.
Rollbacks emit no work. Select 1–16 distinct fields and any nonempty subset
of `create`, `update` and `delete`. Updates require a change to a selected
field. Creates use the newly committed values, and deletes use the previous
snapshot. A deleted scoped row with no current authorization path is
ineligible. Attachments and references are excluded from trigger inputs.

Each trigger starts at the head of the event stream on approval. New events
must be at or after `startAt`. Set `missed: "latest"` and omit `repeat`.
The server queues each eligible event separately, including after downtime.
`delayMinutes` accepts 0–10,080 elapsed minutes from the change. The due
time must precede expiry. The server requires `view`, `history` and
`automate` on the source and selected fields, both when scanning and
at execution. Losing authorization can stop the schedule.

`record-conditions` allows an optional `condition` on either a calendar
or a trigger. Read selected fields from `"event"` or a lookup index.
Use `eq` or `ne` with a typed constant or `null` for a missing value,
or `lt`, `lte`, `gt` or `gte` with a number. Combine tests using `all`,
`any` or `not`, up to 8 operands per group, 5 levels and 32 total nodes.
Lookups run first. A false condition skips the writes and effects.
Cycles, scripts and forward references are rejected.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export function offerTitleRule(ctx: PluginContext, ws: Workspace) {
  if (
    !ctx.env.supports("record-triggers") ||
    !ctx.env.supports("record-conditions")
  ) return "update-client";
  const startAt = Date.now();
  return ctx.records.jobs.schedule(ws, {
    type: "reminder",
    id: ctx.records.allocateId(),
    draft: {
      version: 1, startAt, expiresAt: startAt + 7 * 86400000,
      timeZone: "UTC", missed: "latest", attempts: 2,
      trigger: { actions: ["create"], fields: ["title"], delayMinutes: 5 },
      condition: { from: "event", field: "title", test: "eq", value: "Review" },
      steps: [{ kind: "updateEvent", values: { title: "Ready to review" } }],
    },
  });
}
```

`updateEvent` targets the exact changed record and version. A later edit
blocks the update. It cannot run on a delete. For `map` entries,
`from: "event"` uses an authorized value from the selected snapshot.
Source and destination kinds must match, every copied value must exist,
and the destination must accept the source options and reference type.
The execution identity is the approving account under the pinned enrollment,
policy, package and schema. By default trigger writes cannot start further triggers.
At most 32 events per trigger can wait or run at once.

For a reviewed backfill, pass an active schedule reference to
`jobs.replay(ws, ref, afterEventId)`. Supply a visible event already scanned
as an exclusive lower bound or `null` to revisit all retained changes.
Replay can include older events but cannot run them before `startAt`.
The [retention window](./record-history.md#review-retention) also applies to delayed work.
A previously admitted event never creates another run for this schedule.
To retry an eligible failed run, use `retry` instead. Event run listings
apply current history visibility and retention before paging and omit
source data and event IDs.

## Approved downstream triggers

Check `record-job-chains` before offering this feature. Both triggers must belong to the same account, workspace, extension, approved release and type. Create the receiving rules first. A trigger with `chainOnly: true` accepts matching creates or updates from explicitly linked parents. It ignores direct edits and cannot be backfilled by `replay`. An ordinary trigger ignores changes made by any trigger.

```ts
import type { PluginContext, RecordScheduleRef, Workspace } from "@hashieh-ext/api";

export async function connectRules(ctx: PluginContext, ws: Workspace) {
  if (!ctx.env.supports("record-job-chains")) return "update-client";
  const jobs = ctx.records.jobs;
  const startAt = Date.now();
  const base = {
    version: 1, startAt, expiresAt: startAt + 86400000,
    timeZone: "UTC", missed: "latest", attempts: 2,
  } as const;
  const child = await jobs.schedule(ws, {
    type: "reminder", id: ctx.records.allocateId(),
    draft: {
      ...base,
      trigger: { actions: ["update"], fields: ["title"], chainOnly: true },
      steps: [{ kind: "updateEvent", values: { title: "Reviewed" } }],
    },
  });
  if (child === "cancelled") return child;
  return jobs.schedule(ws, {
    type: "reminder", id: ctx.records.allocateId(),
    draft: {
      ...base,
      trigger: {
        actions: ["create"], fields: ["title"],
        downstream: [{ id: child.id, revision: child.revision }],
      },
      steps: [{ kind: "updateEvent", values: { title: "Pending review" } }],
    },
  });
}

export async function stopExecution(
  ctx: PluginContext, ws: Workspace, schedule: RecordScheduleRef, job: string,
) {
  if (!ctx.env.supports("record-job-chains")) return "update-client";
  return ctx.records.jobs.cancelChain(ws, schedule, job);
}
```

Use the scoped revision returned by `schedule` or `list`. The parent review identifies each immediate target and revision, its action kinds and any additional notification, request or field-copy permissions required along that path. An incoming link never grants a right. Each target must be active and have a matching revision at admission. A pause, resume or other revision change can require recreating the parent with a fresh link. Each worker authenticates its own stored principal and checks the latest policy and actual source record before executing.

One execution allows four levels including the root, four outgoing jobs per run across all changed records and sixteen declared steps in total, including lookups. The elapsed budget ends fifteen minutes after the later of root admission and its due time. Earlier schedule expirations still apply. Admission charges the daily budget for each child and checks its queue. A full branch stops. Previously committed siblings remain committed.

Authorized `runs` pages expose `chain.execution` and `chain.depth`. They omit the private event IDs, rule revisions and source values. The first rejected branch can set `chain.stop` to `loop`, `depth`, `fanout`, `actions`, `deadline`, `quota`, `changed` or `permission_denied`. Review the normal run state and reason too. Use `cancelChain` with an accessible member run, including a completed parent, to stop remaining work across that execution. A cancelled execution reports `cancelled`. Other executions of these schedules remain independent.

A parent commit includes the next jobs, changes and delivery intents. Retried leases and event replay cannot repeat a committed branch. Cancelling leaves completed effects intact. External delivery can repeat if a remote acknowledgement is lost. Deduplicate by `eventId` at the receiver and follow the [delivery retry rules](./record-delivery.md). Never infer remote success from a completed local run.

## Resumable batches

With `record-batches`, call `jobs.batch(ws, request)` for a finite set of
reviewed creates and updates. Supply `type`, a fresh schedule `id`, `startAt`,
`expiresAt`, `attempts`, `chunkSize` and `changes`. Each change uses the
[bulk API](./record-bulk.md) shape, a unique record ID, the same type,
1–32 fields and the expected version on updates. Limit the draft to
32 KiB and 128 changes. Choose 1–16 changes per chunk and at most
16 chunks. Every chunk must pass preflight independently.

Each chunk runs as one atomic transaction with its own receipt. A worker
rechecks permissions and versions for every group, advances the cursor
in that transaction, then releases the job behind older ready work.
A fresh lease protects the next group. A lost claim cannot publish
twice. Successful chunks preserve the retry budget. `runs` returns
`progress.completed`, `remaining`, `total` and `chunks`, plus the total
number of claims and the current claim limit. Failed or cancelled work
retains completed groups. Review the remaining changes before submitting
a replacement plan.

## Time, limits and renewal

- Use integer UTC milliseconds for `startAt` and `expiresAt`. Expiry must be
  in the future, after the start, within 366 days of both the start and the
  current time. The server accepts a start up to one hour in the past.
- Omit `repeat` for one run. `{ minutes: 30 }` uses elapsed intervals of
  1–525,600 minutes. `"daily"` preserves the first run's local wall time in the
  supplied IANA zone. The worker skips nonexistent civil times and uses the
  first occurrence of an overlap, except for an explicit later initial
  instant.
- Check `record-recurrence` for `{ days: 2 }` (1–366 calendar days),
  `{ weekdays: [1, 3, 5] }` (Monday is 1) and calendar months. Use
  `{ months: 2, day: -1 }` for the final day every other month or
  `{ months: 1, weekday: 5, ordinal: -1 }` for the last Friday each month.
  Intervals count 1–12 months from the start month. Use nonzero days
  from −31 to 31 and ordinals from −5 to 5. Missing dates have no slot.
  The first date must match the selector to run on that day.
- Preview UTC milliseconds with
  `jobs.occurrences(ws, type, { startAt, expiresAt, timeZone, repeat }, { first, after })`.
  Request 1–32 dates (default 8). Pass the last instant as the exclusive
  `after`. The server and worker use the same calendar. No slot starts
  at or after expiry. Delays after a change depend on its commit timestamp.
- After downtime, `missed: "latest"` admits the most recent due slot.
  `"skip"` records that slot as skipped when it is at least one minute late.
  Earlier missed slots coalesce. A waiting or running occurrence holds the
  schedule until it resolves. The worker normally polls every ten seconds.
- The default workspace limits are 128 active or paused schedules, 32
  per extension, and 2,048 occurrences per UTC day. Check
  `record-schedule-capacity` for higher configurable allowances. The ceiling
  including retained schedules remains 2,048. Completed job history
  and audit entries have a 90-day cleanup window.
  [Shared record quotas](./record-quotas.md) govern live, daily and
  worker claim allocations per extension. Check `ctx.records.quotas` for
  effective limits, current authorized usage and the next UTC reset.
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

- `pause` stops scheduling. Calendar plans cancel pending occurrences.
  Triggers and batches retain pending jobs and their cursors. `resume`
  revalidates the draft, applies calendar catch-up where relevant and
  continues pending work. During pause, expiry still applies. `cancelRun`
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

## Queue summary

Check `record-job-summary` and ask for `summary: true` only when displaying queue health. This is a connected, on-demand read of one schedule you own. It uses the same workspace, extension, account, administrator and automation checks as individual runs. The grants are `records.read`, `records.manage`, `records.jobs` and, for event triggers, `records.history`. A regular page omits the summary and performs no additional count.

```ts
import type { PluginContext, RecordKey, Workspace } from "@hashieh-ext/api";

export async function inspectQueue(ctx: PluginContext, ws: Workspace, key: RecordKey) {
  if (!ctx.env.supports("record-job-summary")) return;
  const { summary } = await ctx.records.jobs.runs(ws, key, {
    first: 1, summary: true,
  });
  return summary;
}
```

The counts span all visible retained runs, independently of page size or cursor. `waiting` includes delayed work. `retrying` counts waiting runs after a transient failure. `running` counts claimed runs, including abandoned claims until recovered. `failed` counts retained failures. A retry or retention cleanup can change it. `oldestReadyMs` is the server's elapsed time since the earliest available, unexpired waiting job became due. Zero means no measured delay. A paused schedule or quota can still prevent a claim. Event-backed work obeys the same field access and history window as the items. A denied or unsupported read is never a zero.

For slow connected reads, `ctx.diagnostics.snapshot().timings` includes `records.query`, `records.as-of`, `records.export`, and `records.quotas` after use. This measures client elapsed time through authorization, transport and response checks. It does not isolate database CPU time. The existing per-plugin sample limits apply. No query text, filter values, field names, results or credentials go into timing names.

## Deployment and recovery

A combined server or the split worker role runs the queue. The API and sync
roles can accept client requests without processing jobs. Follow the
[complete upgrade and rollback procedure](./record-followup.md#rollout-and-older-clients)
before enabling these operations. Back up PostgreSQL consistently, including
`extension_schedules`, `extension_jobs`, `extension_job_days`,
`extension_job_audit`, `extension_job_effects`, `extension_job_chunks`,
enrollment, user permissions,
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
the attempt history and a blocked revoked schedule. Two additional cases
interrupt a worker immediately after a trigger commits and after the first
batch chunk. They verify duplicate delivery, resume and cancellation.
The suite drives the
real worker directly with cron disabled. See the server checkout's
`src/__tests__/sync/job-recovery.md` for the process boundaries.
