# Committing a group of record changes together

Check `ctx.env.supports("record-transactions")`. The server must also support transaction review and receipts for [structured records](./structured-records.md). This operation needs an online, connected workspace, `records.read`, `records.write`, a registered schema and an approved enrollment. Changes to attachment fields need the corresponding file grant. Keep the proposed changes when a client, server or connection is unavailable. The [bulk preview](./record-bulk.md) has different guarantees and must be offered as a separate user choice.

## Review and apply

Call `allocateRetryKey()` once for each new proposal. Keep that key, the first type and the exact ordered changes in the same authorized scope until the outcome is known. Each update needs the current opaque record version. Reserve new record IDs once with `allocateId()`. The optional `origin` is a UUID that identifies the synchronization source. It does not grant access or replace a retry key.

```ts
import type {
  PluginContext, RecordBulkChange, RecordTransaction, Workspace,
} from "@hashieh-ext/api";

export function propose(ctx: PluginContext, changes: RecordBulkChange[]) {
  if (!ctx.env.supports("record-transactions")) return null;
  return { retryKey: ctx.records.allocateRetryKey(), changes };
}

export async function recover(
  ctx: PluginContext, ws: Workspace, plan: RecordTransaction,
  signal: AbortSignal,
) {
  if (!ctx.env.supports("record-transactions")) return "update-client";
  const type = plan.changes[0].type;
  const prior = await ctx.records.receipt(ws, {
    type, retryKey: plan.retryKey,
  }, { signal });
  return prior ?? ctx.records.commit(ws, plan, { signal });
}
```

Group 1–16 distinct type and UUID pairs in one workspace and extension. The serialized operations must fit in 64 KiB. Put referenced creations before their dependents. Record creates and updates run in list order. The server checks affected relationships, unique values and per-type storage limits at the end of the batch. Updates patch the submitted fields only. Use `null` to clear an optional field.

The server checks the operation against current data in a transaction and discards the preview. The host shows the exact proposed changes. Dismissing the review returns `"cancelled"` and makes no change. The decision expires within two minutes and is bound to the proposal, connection, account, package, enrollment and access state. The server checks authorization and expected revisions again on apply. Cancellation after dispatch cannot retract a commit.

* `committed` returns a stable operation ID and ordered record references. `changed` is false for a no-op. A receipt describes that commit, so fetch current data before a later edit.
* `rejected` identifies the zero-based failing operation and, where permitted, field issues. No write in that group took effect. Edit the proposal and use a new key after correcting it.
* A missing receipt returns `null`. The original request might still be running. Reuse the same plan and key if the user retries. On a timeout or interrupted response, look up the receipt before starting another operation.
* Reusing the key with different content fails. The account, extension and workspace scope remain fixed. Revocation, a changed policy or an incompatible session can prevent recovery. Reconcile against current authorized records in that case.

Use a fresh UUIDv7 key from the host with an accurate clock. Keys expire 30 days after allocation even if a review is open. The server allows five minutes of clock lead. Expired keys cannot be used to retry or look up a result. The default [receipt budget](./record-quotas.md) is 50,000 per namespace. Operators can allow up to 1,000,000. Receipts older than 31 days stop counting and are cleaned up in batches. Never assign a fresh key to an uncertain operation before reconciling its effects.

## Move, link and remove in the same commit

Check `ctx.env.supports("record-mixed-transactions")` in addition to the basic contract. A deletion requires `records.delete` and `records.files.write` for types declaring attachments. Creating a link requires `records.share`. Both relationship operations need the ordinary read and write grants. The active role must authorize the corresponding record actions. Reviewers see old and new fields, any permanent removal, the relationship name, both endpoints and the ID of an existing edge being removed.

Use `remove` with the current version and `move` with the destination used by [hierarchy moves](./record-hierarchy.md). A move is a checked change to the parent, order and applicable scope fields. To apply other edits to the same record, supply one `update` with all those fields instead. Each record may appear only once in `changes`.

The following example assumes a prepared type with a declared hierarchy and a record-to-record relationship. The previous container can be removed only when it has no other incoming references or links.

```ts
import type {
  PluginContext, RecordRef, RecordTransaction, Workspace,
} from "@hashieh-ext/api";

export function relocate(
  ctx: PluginContext, ws: Workspace, old: RecordRef, child: RecordRef,
  next: RecordRef, relationshipKey: string, previousEdge: string,
) {
  if (!ctx.env.supports("record-mixed-transactions")) return "update-client";
  const ref = ({type, id, version}: RecordRef) => ({type, id, version});
  const edge = { type: old.type, key: relationshipKey, to: ref(child) };
  const proposal: RecordTransaction = {
    retryKey: ctx.records.allocateRetryKey(),
    changes: [
      {action: "move", ...ref(child), destination: {parent: next.id, order: 2}},
      {action: "remove", ...ref(old)},
    ],
    relationships: [
      {action: "unlink", ...edge, id: previousEdge, from: ref(old)},
      {action: "link", ...edge, from: ref(next)},
    ],
  };
  return ctx.records.commit(ws, proposal);
}
```

Count both lists toward the 16-operation limit and include at least one record change. Supply each endpoint as exactly `{type, id, version}`. Use the original revision for an updated endpoint and `version: null` only for one created in this batch. The registered owner must declare both endpoint types. Use the existing [relationship API](./record-relationships.md) for a standalone link or a native note or block. Workspace, extension and native-object selectors are rejected in the atomic endpoint format.

Creations and patches run in their listed order. Then the server detaches old links before adding new ones, and removes records in their listed order. Put a parent before a dependent creation and a child before a parent deletion. Each step must respect references, policy, approvals and cycle checks. After all changes, the server verifies relationships and access again, then checks row counts, storage and uniqueness. Two rows can exchange unique values. A replacement can reuse the deleted row’s value and capacity, with a new UUID and a new sequence. The type must fit its allocation after a creation. Lowered allocations still permit cleanup and net reductions without new rows. Duplicates or excess usage reject the whole transaction, including all pending changes to the unique index. If a separate [mandatory decision](./record-scopes.md) is required, submit an approval request. A transaction review cannot stand in for the required votes.

The receipt keeps `items` in input order. A deleted item has `removed: true` and its last live version. `relationships` returns the action, owner type and immutable edge ID in requested order. A failure index refers to `changes` first, followed by `relationships`. The receipt may become unavailable after access changes. An access notice during dispatch causes a fresh authorized lookup before the host returns the result. A connection loss can still leave the outcome unknown.

## Atomic boundary and recovery

The PostgreSQL transaction covers record values, unique indexes, references, sequence allocation, attachment links, audit entries, durable change events, pending delivery work and the retry result. A failed operation leaves no partial record changes or delivery requests. A recorded rejection may remain available for retry. The server can retire an unused staged upload separately.

A notification, external request or independently synchronized note edit is outside this boundary. A record transaction can include reviewed deletions and registered record relationships in the same database. Process delivery work after commit and use receiver-side deduplication where available. Retries of external requests can reach a destination more than once.

Apply `20261229141600_extension_changes` after the [record and attachment migrations](./record-archives.md). For mixed transactions, also deploy all subsequent migrations through `20261230120000_extension_removal_scope`. For adjustable write budgets and private file transfers follow the [full rollout and recovery procedure](./record-followup.md#rollout-and-older-clients). Upgrade the API and worker roles together before enabling the feature. During rollback, pause writers and delivery workers, retain the receipt, event, outbox and audit tables and restore a consistent snapshot of the database and private files if required. Reconcile any already delivered effects before resuming. Disabling an extension preserves its records.
