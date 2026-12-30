# Record synchronization checkpoints

Use `ctx.env.supports("record-sync")` with `records.sync` and `records.read`. The connected server must support checkpoints. These operations need the current workspace’s approved release, a prepared record type and both `view` and `automate` on the target. An actual row write also needs `records.write`, `create` or `change` on the row and its fields, and `records.files.write` for attachment fields. A local workspace reports `unavailable`. A disconnected call never queues a later write.

A source belongs to one workspace, enrolled extension, native account, record type and schema version. The same account can resume from another authorized device. A different account, source or schema starts independently. Use a stable source key starting with a lowercase ASCII letter, then letters, numbers, underscores or hyphens, up to 48 characters.

For [managed two-way synchronization](record-reconciliation.md), use a reviewed service connection. Its server worker can advance delivery and conflict checkpoints when every client is closed. The manual source API below is independent.

For a scoped type, a fresh create must include a permitted placement. Updating a record checks its current placement and the complete proposed placement, including inherited restrictions. A refused field, scope move or transition cannot advance the cursor.

## Save a page position and one record together

The example uses a previously configured `task` type with a text field named `title`. Fetch the external page through a separate approved integration. Supply only a non-secret pagination position and identifier. The host displays the exact position, source, origin, external link and proposed field changes for approval.

```ts
import type {
  PluginContext, RecordSyncBinding, Workspace,
} from "@hashieh-ext/api";

export async function saveTask(
  ctx: PluginContext, ws: Workspace, externalId: string,
  title: string, cursor: string, signal: AbortSignal,
) {
  if (!ctx.env.supports("record-sync")) return "update-client";
  const { sync } = ctx.records;
  const source = { type: "task", source: "issueFeed" };
  const existing = await sync.checkpoint(ws, source, { signal });
  const found = await sync.mapping(ws, { ...source, externalId }, { signal });
  const binding: RecordSyncBinding = found
    ? { ...found, action: "update", values: { title } }
    : { action: "create", id: ctx.records.allocateId(), externalId, values: { title } };
  const result = await sync.advance(ws, {
    ...source, expected: existing?.version ?? null, cursor, binding,
  }, { signal });
  if (result === "cancelled") return result;
  if (result.status === "conflict") return "reload-and-compare";
  if (result.status === "invalid") return result.issues;
  return result.point;
}
```

`expected: null` requires a new source. Otherwise use the current checkpoint version. A mapping version is the current record revision. Fetch both tokens afresh after a session or authorization change. Retain the same record ID when retrying an uncertain creation.

A successful advance atomically updates the position, optional mapping and at most one optional record through the normal server transaction path. An invalid write or conflict leaves those three unchanged. A reviewed update still runs validation, relationship, permission, attachment and uniqueness checks. No external delivery is part of that transaction.

## Link and unlink

Use `binding: {action:"bind", externalId, id, version}` to link an existing record without editing it. With `action:"unbind"` the exact pair and row revision must still exist. Link replacement requires an explicit unlink first. Deleting a record removes its mappings. Each source allows only one external ID per row and one row per external ID. Creating a new association requires full row visibility for both view and automation. This prevents a caller from discovering whether a hidden record occupies an external ID. The reverse query uses `sync.mapping(ws, {type, source, id})`. A missing or no-longer-visible external mapping can return `null`. A direct lookup of a forbidden row can report `permission_denied`.

Omitting `binding` changes just the position. A null cursor clears that position and retains the same origin and mappings. Keep external IDs within 192 characters, starting with an ASCII letter or digit and using letters, digits, dot, underscore, tilde or hyphen. A cursor may contain up to 1,024 ASCII letters, digits, dots, underscores, tildes, hyphens, plus, slash, equals or colon. URLs with a scheme separator are refused. Never store credentials, connection settings or private record contents in either string.

## Avoid echoing your own writes

With `records.history` and permission to read history, compare committed event origins with the source’s current origin. A matching origin is a routing hint. Other authorized writers can supply origin IDs, so never use one to authenticate a change. For strict matching, also compare the returned operation ID. An unchanged update can return an operation ID and advance the checkpoint without emitting a history event.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export async function readOtherChanges(
  ctx: PluginContext, ws: Workspace, signal: AbortSignal, after?: string,
) {
  const { records } = ctx;
  const source = {type: "task", source: "issueFeed"};
  const point = await records.sync.checkpoint(ws, source, {signal});
  const page = await records.history(ws, source.type, {after}, {signal});
  if (page.status !== "page") return "reload-snapshot";
  return {
    next: page.cursor,
    events: page.events.filter(event => !point || event.origin !== point.origin),
  };
}
```

Persist the history cursor separately after processing the returned events, including pages that contain only your own changes. Pass the same history filters when resuming.

## Recovery and limits

A rejected review or aborted preparation publishes nothing. A lost acknowledgement after dispatch can hide an already committed transaction. Reconnect and reread the checkpoint, mapping, record and history before deciding whether to retry. Resolve conflicts using current values and a fresh user review. The host never retries a write automatically.

The server allows 128 sources per account and 4,096 sources and 50,000 mappings per enrolled extension in each workspace. Reuse stable source names. Include `extension_record_checkpoints` and `extension_record_mappings` with the record and authorization tables in consistent backups. A new schema version needs its own synchronization state. The quotas count active schemas. An upgrade retains the previous schema’s positions and links for a possible rollback, and expires older ones. A rollback restores the previous set and removes the newer set. Confirm data ownership before resuming under a replacement enrollment.
