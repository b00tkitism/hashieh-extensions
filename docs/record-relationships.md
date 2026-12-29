# Typed relationships

Use `ctx.env.supports("record-relationships")` before offering commands. A [registered record type](./structured-records.md) owns each set of directed links. Declare both ends as a note, a block or a record. Supply `fromType` or `toType` only for record endpoints, naming another type registered by this extension or the owner type itself. Prepare every participating type before linking. Shared workspaces also need current enrollment for these exact definitions.

In a one-to-many relationship, each target belongs to at most one source. Many-to-many relationships allow several sources per target. Each pair can appear once per relationship. Self-links are rejected. Relationships do not imply a parent tree or prevent longer cycles. For ordered trees use [hierarchies](./record-hierarchy.md).

```ts
import type {
  ConfigureHost, PluginContext, RecordEdge, Workspace,
} from "@hashieh-ext/api";

export function configure(host: ConfigureHost) {
  host.registerRecordType?.({
    type: "excerpt",
    version: 1,
    fields: [{ key: "label", kind: "text", required: true }],
    relationships: [
      {
        key: "cites", from: "record", fromType: "excerpt",
        to: "block", cardinality: "many-to-many",
      },
    ],
  });
}

export async function cite(
  ctx: PluginContext, ws: Workspace, id: string, docId: string, blockId: string,
) {
  if (!ctx.env.supports("record-relationships")) return "update-client";
  const type = "excerpt";
  const key = "cites";
  const to = { kind: "block" as const, docId, blockId };
  const links = ctx.records.relationships;
  const edge = await links.link(ws, {
    type, key, from: { kind: "record", type, id }, to,
  });
  if (edge === "cancelled") return edge;
  return links.list(ws, { type, key, side: "to", endpoint: to });
}

export async function removeCitation(
  ctx: PluginContext, ws: Workspace, edge: RecordEdge,
) {
  return ctx.records.relationships.unlink(ws, edge);
}
```

## Visibility and review

- Read with `records.read`. Use `side: "from"` for outgoing links and `side: "to"` for inverse lookup. Queries require the matching endpoint shape and ID. Results contain IDs, declaration keys and missing sides. They never contain note bodies, labels or record fields.
- Linking also requires `records.write` and `records.share`. Unlinking requires `records.write`. The user reviews the exact operation, type and endpoint IDs. A fresh link gets a new ID. Pass the original edge to `unlink` so an old confirmation cannot remove a new link.
- A declaration involving a note or block also requires `notes.read`. Only native pages from this workspace can be selected. Creating links requires read and copy permission on each note. A block must belong to its page. Shared workspaces verify the block in the server's native search projection and reject unsupported blocks or snapshots above 16 MiB.
- Shared workspaces require an online server, current record rights on every endpoint, create and share rights when linking and delete rights when unlinking. One-to-many links require complete visibility of possible source records or administrative rights for native sources. Links to hidden targets are omitted. An unavailable or forbidden selector can also fail the request.
- A type may declare up to 16 relationships and store up to 128 links touching at most 16 distinct notes. A cancelled review changes nothing. After an interrupted request, list the links again before attempting another change.

## Deletion and recovery

Unlinking preserves both original items. Record deletion refuses any incoming or outgoing link. If a block disappears from a still-readable note, `edge.missing` contains `"from"`, `"to"` or both. The user can unlink that edge. A trashed or restricted page stays hidden. Restore the note or regain access before editing links to it.

After a note has been permanently deleted, call `ctx.records.relationships.removeMissing(ws, type)`. This requires `records.read`, `records.write`, `records.manage`, `records.delete` and `notes.read`. In a shared workspace the account needs administer, delete and view rights. The host asks for confirmation of the count and returns the number removed or `"cancelled"`. Zero means no eligible cleanup. The server requires native deletion tombstones and checks the exact set again on approval. The local host checks the complete local inventory, including Trash. Cleanup preserves links to restricted surviving endpoints on the server.

[Record archives](./record-archives.md) preserve authorized links. Restore links after importing their records. Native note and block links stay in the original workspace.

## Upgrade and verification

Deploy migration `20261229150500_extension_edges` after the structured record and authority tables and before enabling the relationships handlers. Existing types have no links. Schema migrations must preserve relationship declarations. Record keys can be remapped only when the target schema retains the registered relationship semantics. Before rollback disable relationship writes and record removal together, then retain the relationship table and local indexes. Dropping them discards link identities and removes the safeguards against deleting linked records.

The SDK test kit can exercise both directions, cancellation, grants and persistence across a restart. Verify cross-account visibility, simultaneous approvals, cloud deletion and archive round trips on a disposable deployment.
