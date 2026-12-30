# Managed record synchronization

Use an operator-approved [service connection](record-connections.md) when incoming events and outgoing changes must continue with every client closed. The server stores its own checkpoint per service and record. [Manual checkpoints](record-sync.md) are independent.

## Approve the directions

Check `record-connections`, `record-reconciliation` and `record-delivery`. Setting up sync, inspecting progress and resolving conflicts require `records.read`, `records.manage`, `records.connections` and `records.sync`. Configuring both directions also requires `records.write` for incoming fields and `records.export` for outgoing fields. Accepting a remote change requires `records.write`. Keeping a local change requires `records.export`. Keeping a live local record after a remote deletion requires no deletion grant. Enabling or accepting remote deletion and keeping a local deletion also require `records.delete`. The owner must have matching server rights, including view, automation, administration, the requested writes and export. The current record scope and proposed placement must both permit a change.

In the private connection profile set `sync` to an object containing `receive` and `send`. Each lists the permitted subset of `create`, `update` and `delete`. At least one action and one field per direction are required. The host shows these choices in the account review. Receiving creates requires create rights and every required field. An update-only receiver needs change rights for its selected fields, even when it receives only one optional field. Enabling deletion authorizes removal of the entire record. Incoming deletion still checks all field permissions, references, relationships and the exact local revision.

```ts
import type { RecordConnectionProfile } from "@hashieh-ext/api";

async function startService(profile: RecordConnectionProfile) {
  if (!ctx.env.supports("record-reconciliation") ||
      !ctx.env.supports("record-connections") ||
      !ctx.env.supports("record-delivery")) return "update-client";
  if (!profile.sync) return "ordinary-events";
  return ctx.records.connections.change(ws, {
    type: "task",
    step: {
      id: profile.id, action: "link",
      receive: ["title"], send: ["title"],
      sync: {receive: ["create", "update"], send: ["create", "update"]},
      expiresAt: Math.min(profile.expiresAt, Date.now() + 86400000),
    },
  });
}
```

This example assumes an unlinked profile with those exact permissions and a prepared type requiring only `title`. Existing links need `renew` with the current connection revision. Review a [separate outgoing delivery rule](record-delivery.md#approve-a-service-destination) for the complete set of approved send fields and any subset of the approved send events. Each acknowledgement advances the entire record revision. To send fewer fields, narrow the connection first. Scheduled requests require an ordinary connection. Ordinary connections cannot silently acquire synchronization by renewal.

## Exchange revisions

An incoming [signed event](record-connections.md#incoming-service-events) includes a `binding` alongside `eventId`, `sequence` and `values`.

```json
{"externalId":"item-17","revision":2,"action":"update"}
```

The connection sequence orders events across its records. Each external ID has its own sequential revision starting at 1. The ID follows the manual external-ID rules. A new remote record requires `create` and all required fields. An update carries changed values and a delete carries `{}`. A new local record uses its UUID as the remote ID. One connected type, enrollment, schema, owner and service share each pair. A service may never reassign or reuse that pair after deletion.

The receiver checks the signature, sequence, prior revision and current authorization before committing the record, pair, receipt and cursor together. A stale or out-of-order delete cannot erase a newer record. Duplicate retries cannot create another row. Authenticated incoming operation IDs suppress delivery back to the same service. An extension-provided origin alone cannot suppress a change.

The outgoing worker sends the next proposed revision in the same `binding` format with its stable event ID. The service must accept conditionally on the immediately preceding revision, deduplicate by event ID and acknowledge a repeated identical request without repeating its side effects. HTTP 2xx indicates acceptance. A 409 indicates a different current revision. Other unsuccessful responses follow [delivery retries](record-delivery.md#delivery-and-recovery). A worker can lose its local acknowledgement after the remote commit. Recovery repeats the same event, so duplicate prevention at the remote service depends on that protocol.

Before the first outgoing create, the worker commits its identity and event ID, then checks the authorization again before dispatch. If the record is deleted locally while acceptance is uncertain, the worker cannot resend its contents. An approved delete may instead carry `binding.priorCreateEventId` alongside the external ID, action `delete` and revision 2. The service must verify that the very same create event established revision 1 of that external ID. Return 409 without deleting anything if the proof is missing from the service history or differs. Mapped protocols must preserve this check at their selected binding path.

## Review a conflict

Call `connections.progress` on an active connection with `{type, id, first, after}`. Request 1–50 visible pairs per page and pass `next` as `after`. The default page size is 25. Each item reports an external ID, local record ID, last accepted service revision, conditional token and one state.

| State | Meaning |
| --- | --- |
| `current` | Both sides last agreed on this local revision. |
| `changed` | There is a newer local revision or local deletion. Check delivery history for pending or failed attempts. |
| `awaiting` | Initial acceptance is uncertain or the service rejected a revision. Allow pending retries or supply the next signed service event for comparison. |
| `conflict` | There is an incoming change to a locally edited record. Neither version has silently replaced the other. |
| `removed` | The pair is retired. Its ID remains reserved. |

A conflict retained for review returns HTTP 409 with an advanced `next`. The local record stays intact, and further changes for that pair wait for a decision. A 409 with an unchanged position leaves the event unconsumed. Respect the returned cursor before retrying.

```ts
import type { RecordServiceCheckpoint } from "@hashieh-ext/api";

async function decide(
  id: string, item: RecordServiceCheckpoint, accept: "local" | "remote",
) {
  if (item.state !== "conflict" || !item.incoming) return "refresh";
  const { record, token, incoming: change, deletedLocally } = item;
  if (deletedLocally && accept !== "local") return "cannot-restore";
  return ctx.records.connections.reconcile(ws, {
    type: "task", id, record, token, change, accept, deletedLocally,
  });
}
```

If a first outgoing create gets a 409 and the next signed service event is a create for that same external ID, the host offers an update conflict. Choosing local keeps progress at `changed` until the service confirms an update. The original delivery can resume as an update only when the connection and the current rule both approve updates. A fresh conditional request after review has its own event ID. Retries reuse it.

The approval shows the exact old and proposed values. Declining returns `cancelled`. If the record, authorization or pending decision changes, reload and review again. Accepting the service version applies its change or removal. A partial update that would skip other unsent fields returns `conflict` and leaves the decision pending. Expired history requires a complete update. Keeping the local version preserves the record. An eligible skipped update can resume through its existing approved delivery rule. Keeping a local record after a service deletion retires the pair. A successful decision returns `reconciled`.

A local deletion can also conflict with an incoming update. The checkpoint then includes `deletedLocally: true`. Pass this flag through unchanged. Only the keep-local decision is available and it requires current deletion authorization. This keeps the record deleted and can resume an eligible outgoing deletion. The host cannot restore a removed ID through a synchronization decision.

## Recovery and verification

Keep the connection tables, `extension_connection_bindings`, incoming receipts, delivery attempts, record history and authorization tables together in backups. Apply the synchronization and pending-create migrations before starting workers. Stop processing before downgrade, preserve the additive tables and reconcile remote acknowledgements before replay. A new enrollment or schema needs a separate service ID. Retiring a revoked connection after its retention window also retires its pairs. Up to 50,000 pairs per workspace extension and 128 simultaneous pending conflicts per connection are supported. A scoped deletion requires a stored deletion marker, matching ancestry and current scope permissions at delivery and review. If the server cannot prove these, the checkpoint and outgoing deletion are unavailable. Earlier pending revisions are processed first. Waiting for a predecessor consumes no delivery attempts.

Gateway tests matching `record reconciliation*` use disposable PostgreSQL state and a simulated service. They cover simultaneous edits, stale reviews, duplicate events, reordered deletion, lost acknowledgement and recovery by another worker. A connected browser check can additionally use the isolated signed service fixture to exercise cancellation and acceptance. No live third party is required.
