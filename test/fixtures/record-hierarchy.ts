import type {
  ConfigureHost,
  PluginContext,
  RecordData,
  RecordHierarchy,
  RecordHierarchyNode,
  RecordHierarchyPage,
  RecordPosition,
  RecordType,
  WorkspaceInfo,
} from "@hashieh-ext/api";

const spec: RecordType = {
  type: "outlineTree",
  version: 1,
  hierarchy: { parent: "up", order: "rank" },
  relationships: [
    {
      key: "owns",
      from: "record",
      fromType: "outlineTree",
      to: "record",
      toType: "outlineTree",
      cardinality: "one-to-many",
    },
    {
      key: "mentions",
      from: "record",
      fromType: "outlineTree",
      to: "note",
      cardinality: "many-to-many",
    },
    { key: "cites", from: "note", to: "block", cardinality: "many-to-many" },
  ],
  fields: [
    { key: "label", kind: "text", required: true },
    { key: "up", kind: "reference", targetType: "outlineTree" },
    { key: "rank", kind: "number", required: true },
  ],
};

export function configureRecordHierarchy(host: ConfigureHost) {
  host.registerRecordType?.(spec);
}

export function recordHierarchyFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const tree: RecordHierarchy = ctx.records.hierarchy;
  return {
    async exerciseHierarchy() {
      const ws = workspace(),
        type = spec.type;
      await ctx.records.prepare(ws, type);
      const opts = { signal: new AbortController().signal };
      const make = async (label: string, rank: number, parent?: RecordData) => {
        const id = ctx.records.allocateId();
        const result = await ctx.records.create(
          ws,
          {
            type,
            id,
            values: { label, rank, ...(parent ? { up: parent.id } : {}) },
          },
          opts,
        );
        if (result.status !== "ok") throw new Error("Cannot seed tree");
        return result.record;
      };
      const root = await make("ریشه", 10);
      const second = await make("Second", 20, root);
      const first = await make("First", 10, root);
      const leaf = await make("Leaf", 1, first);
      const left: RecordHierarchyPage = await tree.children(ws, type, {
        parent: root.id,
        first: 1,
        ...opts,
      });
      const right = await tree.children(ws, type, {
        parent: root.id,
        first: 1,
        after: left.next,
        snapshot: left.snapshot,
        ...opts,
      });
      const snapshot = (row: RecordHierarchyNode) => [
        row.id,
        row.parent,
        row.order,
        row.type,
        row.version,
      ];
      const direct = await tree.ancestors(ws, leaf, opts);
      const cycle = await ctx.records.update(ws, root, { up: leaf.id }, opts);
      const invalid = await tree.move(
        ws,
        first,
        { parent: leaf.id, order: 1 },
        opts,
      );
      const position: RecordPosition = { parent: root.id, order: 5 };
      const moved = await tree.move(ws, right.items[0], position, opts);
      if (moved.status !== "ok") throw new Error("Cannot reorder");
      const stale = await tree
        .move(ws, second, position, opts)
        .catch((error) => error.code);
      const oldPage = await tree
        .children(ws, type, {
          parent: root.id,
          snapshot: left.snapshot,
          ...opts,
        })
        .catch((error) => error.code);
      const reordered = await tree.children(ws, type, {
        parent: root.id,
        ...opts,
      });
      await tree.move(ws, leaf, { parent: second.id, order: -1 }, opts);
      const ancestors = await tree.ancestors(ws, leaf, opts);
      const detached = await tree.move(
        ws,
        first,
        { parent: null, order: 100 },
        opts,
      );
      const final = await tree.ancestors(ws, first, opts);
      return {
        enabled: ctx.env.supports("record-hierarchy"),
        root: root.id,
        first: first.id,
        second: second.id,
        leaf: leaf.id,
        left: snapshot(left.items[0]),
        right: snapshot(right.items[0]),
        firstVersion: first.version,
        secondVersion: second.version,
        direct: direct.items.map((item) => item.id),
        cycle,
        invalid,
        stale,
        oldPage,
        reordered: reordered.items.map((item) => item.id),
        moved: moved.record.values,
        parents: ancestors.items.map((item) => item.id),
        detached: detached.status,
        final: final.total,
      };
    },
  };
}
