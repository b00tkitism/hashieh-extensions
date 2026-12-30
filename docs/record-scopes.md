# Scoped records, counters and runtime rules

Use scopes when two groups in one workspace need different rights on the same record type. Registration declares the scope field and any hierarchy or counters. A native workspace administrator can review changes directly or delegate specific actions for named scopes. Each shared change receives a separate review.

## Check support

Use `ctx.env.supports` with `record-scopes`, `record-inheritance`, `record-counters`, `record-runtime-checks`, `record-transitions` and `record-guards` for the features you need. Check `record-delegates`, `record-choices`, `record-scope-limits` and `record-counter-visibility` before using the corresponding operations below. These flags describe host support. Use a matching server and worker with the full ordered database migrations. Local workspaces cannot prepare scoped types. An unavailable server, access denial or stale policy must leave the proposed edit with its author.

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

The following example revises an existing enrollment whose approved roles include `editor` with view, create and change rights and `reviewer` with view and approve rights. Their release bindings must already cover the supplied accounts. The example creates the `east` scope. If it already exists, use a revision-checked partial update to preserve other policies and memberships.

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
  if (existing.some(scope => scope.key === "east")) throw new Error("Scope already exists");
  const site: RecordAccessScope = {
    key: "east",
    bindings: [{ accountId: writer, role: "editor" }, { accountId: reviewer, role: "reviewer" }],
    policies: [{ type: "observation", rules }],
  };
  return ctx.records.authorize(ws, {
    expected: prior.policyVersion,
    policy: { ...prior.policy, scopes: [...existing, site] },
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

Individual account and native-role bindings can expire. Each action needs an eligible role held in both the release and the scope. That role must survive every applicable field, type, record and ancestor restriction. Native workspace and schema checks are additional limits. Remove a binding or the scope to withdraw access. Removing a scope preserves data and counter state. Reusing the same key can expose existing rows to newly approved members. A policy edit invalidates interactive leases and pending interactive reviews. With `record-selective-authorization`, unrelated changes leave existing work authorized when its applicable grants and rules still match. Always recheck the status of dependent work after a change.

## Delegate one scope

`records.authorize` and `records.read` allow an approved package to ask for a review. The server still checks the current workspace, package, release policy and actor. Only a native administrator may inspect the entire policy, declare delegates, change the scope tree, change counter readers or replace release roles. The following addition to an existing policy grants a named workspace editor a bounded assignment. The editor must already have a readable role under the release and the target scope.

```ts
import type { RecordAccessScope, RecordScopeDelegate } from "@hashieh-ext/api";

export function delegateSite(site: RecordAccessScope, accountId: string): RecordAccessScope {
  const grant: RecordScopeDelegate = {
    id: "eastLead", accountId, actions: ["membership", "roles", "rules", "choices"],
    roles: ["reader", "editor"], expiresAt: Date.now() + 86_400_000, descendants: true,
  };
  return { ...site, delegates: [...(site.delegates ?? []), grant] };
}
```

Set `parent: "east"` on a child scope to make administrative ancestry explicit. A child inherits a grant only when the ancestor opted into `descendants`. The nearest declaration for that account takes precedence, including an expired declaration. Record membership, field rights and record parentage are independent of this tree. Grant IDs must be unique in the policy. A scope accepts one declaration per account and up to 32 delegates. Guests and viewers cannot exercise a delegation.

| Action | Permitted operation |
| --- | --- |
| `membership` | Add or remove a named member. With this action alone the first role is the default and only assignable role. |
| `roles` | Replace an existing named role or change its expiry with `assign`. Both roles must be allowed. Combining both member actions also permits multiple named roles. |
| `rules` | Replace the visible `require`, `allow` and `check` rules of a type. Approval guards, transitions and hidden predicates remain in force. |
| `choices` | Manage an opted-in editable field. An accompanying rule edit requires `rules` too. |

Delegates cannot change their own memberships, another delegate, native-role bindings or roles carrying `administer`. A named addition or assignment must already qualify under the release and have an absolute expiry no later than its grant. Delegates cannot delegate further. A scoped audit records the actor, grant ID when delegated, target scope, operation and previous and new revisions.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function invite(ctx: PluginContext, ws: Workspace, accountId: string) {
  const first = await ctx.records.scopeMembers(ws, { scope: "east", first: 25 });
  if (!first.actions.includes("membership") || !first.roles.includes("reader")) {
    throw new Error("Missing membership grant");
  }
  return ctx.records.updateScope(ws, {
    scope: first.scope, expected: first.policyVersion,
    change: {
      kind: "add", accountId, role: "reader",
      expiresAt: Math.min(first.expiresAt ?? Infinity, Date.now() + 3_600_000),
    },
  });
}
```

`scopeMembers` returns the permitted subset of named bindings and rules for a delegate. Administrators can see native bindings too. Page with `{ scope, first, after: page.next }`. The default page contains up to 50 bindings and the maximum is 100. A cursor belongs to one scope and policy revision. `updateScope` asks the host to review the exact change, then returns `{ scope, policyVersion }` or `"cancelled"`. On `stale`, discard old cursors, reload the page and reconcile the proposed change against the latest data. A review racing a revocation cannot commit after that revocation. An unchanged scoped edit returns `version` without creating a revision. Only a native administrator can submit a complete unchanged authorization to revoke outstanding work.

## Scope capacity

The service enforces three independent quotas under the authorization lock. `ctx.records.quotas(ws, type)` returns effective limits and, for authorized administrators, actual usage including the largest membership list.

| Quota | Default | Upper bound |
| --- | ---: | ---: |
| `scopes` | 64 | 512 |
| `bindingsPerScope` | 128 | 1,024 |
| `scopeBindings` | 256 | 4,096 |

Operators can raise ceilings with `AFFINE_RECORD_QUOTAS`. For example, `{"scopes":128,"bindingsPerScope":256,"scopeBindings":1024}` raises all three. Administrators can lower the allocation through `policy.limits`. Existing assignments survive a reduction. Remove excess bindings or shorten their lifetimes before adding new ones. The full authorization request, including definitions and policy, is bounded to 512 KiB. Large labels, IDs and rules share this budget.

## Runtime choice IDs

For a new scoped single-choice field add `runtimeChoices: true` to its registration. Keep `options` as the nonempty list of seed IDs. Scopes without overrides display those IDs as labels. Static fields keep their registered checks. Use scope policies for transitions on dynamic fields. The separate `reading` example below assumes a runtime field named `condition` with seed IDs `fresh` and `fixed` and no transition rules. The earlier `observation.state` field is static.

A published override reserves its IDs even before a type is prepared. Keep the field key, mode and registered seeds stable across releases. To adopt a runtime set on an existing type, use an optional new field in a [schema migration](./record-migrations.md) and copy values through ordinary authorized updates. Keep the static field for existing readers.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function retireFresh(ctx: PluginContext, ws: Workspace) {
  const location = { scope: "east", type: "reading", field: "condition" };
  const set = await ctx.records.choiceValues(ws, location);
  return ctx.records.updateScope(ws, {
    scope: set.scope, expected: set.policyVersion,
    change: {
      kind: "choices", type: set.type, field: set.field,
      options: set.options.map(item => item.id === "fresh" ? { ...item, retired: true } : item),
    },
  });
}
```

`choiceValues` requires `records.read` and current visibility of the scope and field. Display the ordered options and exclude retired values from the picker. Keep only the IDs in records, filters and rules. Each set admits up to 64 unique IDs including retired ones, at least one active value and labels of 1–128 characters. Reorder the array, rename a label or append a new ID without changing the registered package. Once published, an ID must stay in the set. Retirement is permanent and freezes its last label, including across rollback or removal and restoration of a scope.

Before retiring an ID used by an entry or destination branch, publish compatible rules in the same `choices` change. For an administrator, `rules` replaces **all** rules of that type in the scope. Preserve the controls you need. Omission retains existing rules. Move retired IDs out of initial and destination branches and provide an exit edge for each retired ID. Static transition rules use their existing `retired` list. Dynamic sets use `retired: true` on the option itself.

Renames preserve historical references and saved filters. Retiring a value blocks new selection and moves into a scope that rejects it. Existing rows keep their ID and can change unrelated fields. To migrate those rows, query the retired ID, then submit revision-checked updates to an active destination following applicable transition and approval rules. Reload metadata and records on `stale`, handle field-level `choice` issues for invalid selections, and correct conflicting transitions or removed IDs on a policy `version` failure. An outstanding decision cannot select a value retired before commit.

## Validation and decisions

Each scoped type can have up to 24 rules. A `when` list combines up to eight conditions with AND. Presence excludes a missing value and blank text. A missing operand fails a comparison, including `ne`. Compare a scalar to a literal or another field of the same kind. Numeric, date and duration fields support ordered comparisons. `require` checks presence, `allow` limits an optional value to an explicit list, and `check` evaluates one predicate. The server validates all names, kinds, values and role actions before publication. Static schema checks always apply.

A transition policy uses stable IDs of a required choice field. An initial branch governs creation and entering a scope. An edge checks the previous field value, proposed value, prerequisites and optional named roles in the write transaction. Put an old ID in `retired` and allow exit edges from it. Existing rows can retain it while unrelated fields change. New entries cannot select it.

All matching approval rules must pass, including when a condition becomes true with a protected value already set. The configured threshold and every named participant must qualify. Check `record-expanded-guards` for references, attachments, moves, scope transfers and registered relationships between records. Submit the exact changes through [approvals](./record-approvals.md). The server binds the decision to placement, revisions, requester, applicable policy and reviewed effects. A direct commit, import, worker or synchronization write cannot supply a vote.

`validate` provides local structural feedback. A server write or reviewed preview applies current policy even when the draft predates it. Handle `invalid` issues by field and code, including `condition`, `transition` and `approval`. A hidden dependency produces a permission refusal independent of its value. Never infer that an omitted value is empty.

## Allocation, retries and recovery

Declare one to four counter keys in the scope contract. Each counter starts at one for its workspace, extension, type and scope. Records carry read-only numbers when visible. The server increments the whole set in the creation transaction. A preview, rollback or failed write consumes none. The per-counter maximum defaults to 1,000,000. Exhaustion of any counter rejects creation with `limit`. No SDK method reads or resets a counter head.

For a direct create, reuse the original UUID and exact proposal under the same release, policy, account and permission generation. A matching retry can recover the same unchanged creation. Once edited or deleted, reconcile the original ID before any new attempt. Use [transaction receipts](./record-transactions.md) for a durable outcome across later edits. Deleting a record retires its UUID and number. A move allocates nothing and suppresses the number away from its original scope. A move back can show the same number.

By default only non-guest administrators with history rights, a visible scope field and unrestricted row access can see assigned numbers. An administrator can add `counterReaders: [{ type: "observation", counter: "sample", roles: ["editor"] }]` to the issuing scope. An editor with the same role at release, scope, record and scope-field level then sees `record.counters?.sample` on normal reads and queries. Other counter keys stay private. Guests, hidden records, exports, historical snapshots and offline caches receive no such grant. A counter grant conveys no right to history, administration, the next number or any other scope.

Format labels in the client. A logical import creates new allocations for new rows. For disaster recovery restore the entire consistent database, including `extension_scope_counters`, `extension_record_choice_sets`, live record assignments, removed IDs, policy snapshots and transaction receipts. Never restore only the live rows or lower the high-water mark independently.
