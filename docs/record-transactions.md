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

Group 1–16 distinct type and UUID pairs in one workspace and extension. The serialized operations must fit in 64 KiB. Put referenced creations before their dependents. Operations run in list order and the server also checks the final state of the affected relationships. Every intermediate write must respect uniqueness. Updates patch the submitted fields only. Use `null` to clear an optional field.

The server checks the operation against current data in a transaction and discards the preview. The host shows the exact proposed changes. Dismissing the review returns `"cancelled"` and makes no change. The decision expires within two minutes and is bound to the proposal, connection, account, package, enrollment and access state. The server checks authorization and expected revisions again on apply. Cancellation after dispatch cannot retract a commit.

* `committed` returns a stable operation ID and ordered record references. `changed` is false for a no-op. A receipt describes that commit, so fetch current data before a later edit.
* `rejected` identifies the zero-based failing operation and, where permitted, field issues. No write in that group took effect. Edit the proposal and use a new key after correcting it.
* A missing receipt returns `null`. The original request might still be running. Reuse the same plan and key if the user retries. On a timeout or interrupted response, look up the receipt before starting another operation.
* Reusing the key with different content fails. The account, extension and workspace scope remain fixed. Revocation, a changed policy or an incompatible session can prevent recovery. Reconcile against current authorized records in that case.

Use a fresh UUIDv7 key from the host with an accurate clock. Keys expire 30 days after allocation even if a review is open. The server allows five minutes of clock lead. Expired keys cannot be used to retry or look up a result. A namespace can retain 50,000 receipts, with cleanup of receipts older than 31 days on subsequent plans. Never assign a fresh key to an uncertain operation before reconciling its effects.

## Atomic boundary and recovery

The PostgreSQL transaction covers record values, unique indexes, references, sequence allocation, attachment links, audit entries, durable change events, pending delivery work and the retry result. A failed operation leaves no partial record changes or delivery requests. A recorded rejection may remain available for retry. The server can retire an unused staged upload separately.

A notification, external request or independently synchronized note edit is outside this boundary. The transaction accepts only record creates and updates. Process delivery work after commit and use receiver-side deduplication where available. Retries of external requests can reach a destination more than once.

Apply `20261229141600_extension_changes` after the [record and attachment migrations](./record-archives.md). Upgrade the API and worker roles together before enabling the feature. During rollback, pause writers and delivery workers, retain the receipt, event, outbox and audit tables and restore a consistent database snapshot if required. Reconcile any already delivered effects before resuming. Disabling an extension preserves its records.
