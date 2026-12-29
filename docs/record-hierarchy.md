# Record hierarchies

Use `ctx.env.supports("record-hierarchy")` to check availability. A hierarchy belongs to a [registered record type](./structured-records.md). Its parent field must be an optional reference back to the same type. Its order field must be a required number. Both fields allow duplicate values.

```ts
import type {
  ConfigureHost,
  PluginContext,
  RecordHierarchyNode,
  Workspace,
} from "@hashieh-ext/api";

export function configure(host: ConfigureHost) {
  host.registerRecordType?.({
    type: "outline",
    version: 1,
    hierarchy: { parent: "up", order: "rank" },
    fields: [
      { key: "title", kind: "text", required: true },
      { key: "up", kind: "reference", targetType: "outline" },
      { key: "rank", kind: "number", required: true },
    ],
  });
}

async function roots(ctx: PluginContext, ws: Workspace) {
  if (!ctx.env.supports("record-hierarchy")) return [];
  const page = await ctx.records.hierarchy.children(ws, "outline", {
    parent: null,
    first: 20,
  });
  return page.items;
}

async function reparent(
  ctx: PluginContext,
  ws: Workspace,
  node: RecordHierarchyNode,
  parent: string | null,
) {
  return ctx.records.hierarchy.move(ws, node, { parent, order: 10 });
}
```

Register the type synchronously. An authorized administrator prepares it with `ctx.records.prepare(ws, "outline")`. When creating a root, omit `up`. Set `up` to another row’s ID for a child. Every row needs a rank.

## Read the tree

Both traversal methods require `records.read`. `children` returns the immediate children of an ID. A null parent selects roots. The order is ascending by rank, then by stable record ID. `ancestors(ws, key, options)` returns the immediate parent first and walks up to the root. A root has no ancestors. Nodes include the type, ID, version, parent and rank. Request full content with `ctx.records.get(ws, node)`.

Use `first` from 1 to 50. The default is 25. For the next page, send `after: page.next` and `snapshot: page.snapshot` with the same target. If the snapshot is stale, start again. Each method accepts an abort signal in its options.

The server checks current access to the rows and hierarchy fields. Hidden siblings contribute neither entries nor counts. An inaccessible ancestor stops traversal with a permission error. Callers receive no partial path through hidden records.

## Change position

A move requires `records.read`, `records.write` and permission to change both fields. The host writes parent and rank together using the node’s exact current version. Use a null parent to detach a branch. Choose a rank between two siblings, such as 15 between 10 and 20. Ranks are finite numbers bounded by the safe integer range. Equal ranks use the ID tie-breaker. Siblings keep their ranks.

Moving a branch preserves its descendants. A cycle is rejected with a field issue whose code is `cycle`. A missing target produces `reference`. The depth limit is 128 edges, including the deepest descendant after a move. Moving an existing branch beneath a parent requires visibility of all parent relationships. This prevents the depth check from revealing hidden descendants. A simultaneous edit can make a version stale. Reload the affected nodes before proposing a new position. These checks also apply when updating the parent through normal record writes.

## Storage and upgrades

Connected workspaces require an online record service with the hierarchy handler, record reference table and inverse reference index. The app checks server permissions for each traversal. Local workspaces can use hierarchies offline on the device. Their small navigation index is written in the same transaction as the row.

A schema migration can rename hierarchy fields while preserving parentage and rank. Introducing hierarchy semantics on existing references, removing them or changing which fields form the tree requires a separate data conversion. Before downgrading, disable extensions relying on this schema and retain their records until the supporting client and server are available again. Clients that lack support should leave the tree untouched.
