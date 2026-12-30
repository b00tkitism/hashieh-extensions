# Scoped records, counters and runtime rules

Use scopes when two groups in one workspace need different rights on the same record type. Registration declares the scope field and any hierarchy or counters. A native workspace administrator reviews membership and rule changes separately. They do not install new code.

## Check support

Use `ctx.env.supports` with `record-scopes`, `record-inheritance`, `record-counters`, `record-runtime-checks`, `record-transitions` and `record-guards` for the features you need. These flags describe host support. Use a matching server and worker with the full ordered database migrations. Local workspaces cannot prepare scoped types. An unavailable server, access denial or stale policy must leave the proposed edit with its author.

The normal [record grants](./structured-records.md) still apply. Read with `records.read`, write with `records.write`, prepare with `records.manage` and inspect or propose workspace policies with `records.authorize` and administrator access. The existing [approval grants](./record-approvals.md) apply for voting. User-facing labels and formatting belong in the extension.

## Register the schema once

```ts
import type { ConfigureHost, RecordType } from "@hashieh-ext/api";

export const observation: RecordType = {
  type: "observation",
  version: 1,
  scope: { field: "site", counters: [{ key: "sample", maximum: 4096 }] },
  fields: [
    { key: "site", kind: "text", required: true },
    { key: "state", kind: "choice", required: true, options: ["fresh", "fixed"] },
    { key: "value", kind: "number", required: true },
    { key: "minimum", kind: "number" },
    { key: "correction", kind: "text" },
  ],
};

export function configure(host: ConfigureHost) {
  host.registerRecordType?.(observation);
}
```

A direct scope uses a required, non-unique text field with stable keys. With `scope.inherit: true` declare a [hierarchy](./record-hierarchy.md), make the scope field optional and supply exactly one of the scope key on a root or the parent ID on a child. Other references convey no rights. Native document, file and sharing checks remain independent. Missing parents, cycles, excessive depth and contradictory placement are rejected. The maximum tree depth is 128.

A move checks view, change and share access on both sides for affected rows, including descendants. The caller must be able to see all their fields. The destination applies its entry rules. Passing `scope` to `hierarchy.move` promotes a child to a root. A committed transfer invalidates active access checks and refreshes subsequent reads. A refused move leaves the original tree intact. Preserve the registered scope contract and parent interpretation across upgrades.

## Publish and recover a rule change

The following example revises an existing enrollment whose approved roles include `editor` with view, create and change rights and `reviewer` with view and approve rights. Their release bindings must already cover the supplied accounts. Keep other policies and memberships when editing one entry.

```ts
import type { PluginContext, RecordAccessScope, RuntimeRule, Workspace } from "@hashieh-ext/api";

const rules: RuntimeRule[] = [
  { kind: "require", field: "minimum", when: [{ field: "state", op: "eq", value: "fixed" }] },
  { kind: "check", test: { field: "value", op: "gte", other: "minimum" },
    when: [{ field: "minimum", op: "present" }] },
  { kind: "transition", field: "state", initial: [{ to: "fresh" }],
    edges: [{ from: "fresh", to: "fixed", roles: ["editor"],
      when: [{ field: "minimum", op: "present" }] }] },
  { kind: "approval", fields: ["correction"], required: 1, reviewers: ["reviewer"] },
];

export async function publishSite(ctx: PluginContext, ws: Workspace, writer: string, reviewer: string) {
  const prior = await ctx.records.policy(ws);
  if (!prior) throw new Error("Approve the release and its roles first");
  const existing = prior.policy.scopes ?? [];
  const site: RecordAccessScope = {
    key: "east",
    bindings: [{ accountId: writer, role: "editor" }, { accountId: reviewer, role: "reviewer" }],
    policies: [{ type: "observation", rules }],
  };
  return ctx.records.authorize(ws, {
    expected: prior.policyVersion,
    policy: { ...prior.policy, scopes: [...existing.filter(s => s.key !== site.key), site] },
  });
}

export async function restorePrevious(ctx: PluginContext, ws: Workspace) {
  const active = await ctx.records.policy(ws);
  if (!active) return "no-policy";
  const revision = await ctx.records.policyRevision(ws, active.policyVersion);
  if (!revision?.previous) return "no-predecessor";
  const earlier = await ctx.records.policyRevision(ws, revision.previous);
  if (!earlier) return "outside-retention";
  return ctx.records.authorize(ws, {
    expected: active.policyVersion,
    policy: earlier.current.policy,
  });
}
```

The native prompt previews the full replacement and release identity before saving. Use the reviewed revision as `expected`. Dismissal returns `"cancelled"`. On `stale`, load the current policy and show the conflict before retrying. Each accepted revision records the approver and date. The last 16 snapshots are retained. Rollback submits the earlier data for fresh validation and creates another revision. Check the entire policy, including all temporary grants and allocations, before approving it.

A policy supports up to 64 scopes, 128 bindings per scope and 256 scope bindings in total. Individual account and native-role bindings can expire. Each action needs an eligible role held in both the release and the scope. That role must survive every applicable field, type, record and ancestor restriction. Native workspace and schema checks are additional limits. Remove a binding or the scope to withdraw access. Removing a scope preserves data and counter state. Reusing the same key can expose existing rows to newly approved members. Changes invalidate old leases and reviewed work. Reauthorize queued work explicitly after reviewing the new policy.

## Validation and decisions

Each scoped type can have up to 24 rules. A `when` list combines up to eight conditions with AND. Presence excludes a missing value and blank text. A missing operand fails a comparison, including `ne`. Compare a scalar to a literal or another field of the same kind. Numeric, date and duration fields support ordered comparisons. `require` checks presence, `allow` limits an optional value to an explicit list, and `check` evaluates one predicate. The server validates all names, kinds, values and role actions before publication. Static schema checks always apply.

A transition policy uses stable IDs of a required choice field. An initial branch governs creation and entering a scope. An edge checks the previous field value, proposed value, prerequisites and optional named roles in the write transaction. Put an old ID in `retired` and allow exit edges from it. Existing rows can retain it while unrelated fields change. New entries cannot select it.

An approval rule applies to the named scalar changes, including creation and entering a condition with a protected value already set. All matching rules must pass. The configured threshold and every named participant must qualify. Submit the exact scalar edits through [approvals](./record-approvals.md) and wait for the authorized decision. The server binds the decision to placement, revision, requester, policy and the reviewed values. A direct commit, import, worker or synchronization write cannot supply a vote. An attachment, reference, scope field or hierarchy order cannot itself be a guarded field. Types requiring attachments or references cannot use this scalar proposal format. A move into a guarded scope with a protected value requires clearing it before the move and submitting a separate reviewed update in the destination.

`validate` provides local structural feedback. A server write or reviewed preview applies current policy even when the draft predates it. Handle `invalid` issues by field and code, including `condition`, `transition` and `approval`. A hidden dependency produces a permission refusal independent of its value. Never infer that an omitted value is empty.

## Allocation, retries and recovery

Declare one to four counter keys in the scope contract. Each counter starts at one for its workspace, extension, type and scope. Records carry read-only numbers when visible. The server increments the whole set in the creation transaction. A preview, rollback or failed write consumes none. The per-counter maximum defaults to 1,000,000. Exhaustion of any counter rejects creation with `limit`. No SDK method reads or resets a counter head.

For a direct create, reuse the original UUID and exact proposal under the same release, policy, account and permission generation. A matching retry can recover the same unchanged creation. Once edited or deleted, reconcile the original ID before any new attempt. Use [transaction receipts](./record-transactions.md) for a durable outcome across later edits. Deleting a record retires its UUID and number. A move allocates nothing and suppresses the number away from its original scope. A move back can show the same number.

Only non-guest administrators with history rights, a visible scope field and unrestricted row access can see numbers on the normal record projection. An export or public view cannot count on receiving them. Format labels in the client. A logical import creates new allocations for new rows. For disaster recovery restore the entire consistent database, including `extension_scope_counters`, live record assignments, removed IDs, policy snapshots and transaction receipts. Never restore only the live rows or lower the high-water mark independently.
