import type {
  PluginContext,
  WorkspaceInfo,
  RecordEdge,
  RelationshipDraft,
  RelationshipEndpoint,
  RecordRelationships,
} from "@hashieh-ext/api";

export function recordRelationshipsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api: RecordRelationships = ctx.records.relationships;
  const type = "outlineTree";
  const drafts: RelationshipDraft[] = [];
  const saved = new Map<number, RecordEdge>();
  const options = () => ({ signal: new AbortController().signal });
  return {
    async seedRelationships() {
      const ws = workspace();
      saved.clear();
      drafts.length = 0;
      await ctx.records.prepare(ws, type);
      const make = async (
        label: string,
        rank: number,
      ): Promise<RelationshipEndpoint> => {
        const id = ctx.records.allocateId();
        const result = await ctx.records.create(
          ws,
          { type, id, values: { label, rank } },
          options(),
        );
        if (result.status !== "ok")
          throw new Error("Cannot create relationship endpoint");
        return { kind: "record", type, id };
      };
      // Create both records before native note creation invalidates the
      // workspace permission generation during document synchronization.
      const a = await make("Team", 10),
        b = await make("Item", 20);
      const source = await ctx.docs.create(ws, {
        title: "Relationship source",
        blocks: [{ flavour: "affine:paragraph", text: "Related" }],
      });
      const docId = await ctx.docs.create(ws, {
        title: "مقصد پیوند",
        blocks: [{ flavour: "affine:paragraph", text: "Destination block" }],
      });
      const block = (await ctx.docs.readBlocks(ws, docId))?.find(
        (row) => row.text === "Destination block",
      );
      if (!block) throw new Error("Missing relationship block");
      const note: RelationshipEndpoint = { kind: "note", docId: source };
      drafts.push(
        { type, key: "owns", from: a, to: b },
        { type, key: "mentions", from: a, to: note },
        {
          type,
          key: "cites",
          from: note,
          to: { kind: "block", docId, blockId: block.id },
        },
      );
      return {
        enabled: ctx.env.supports("record-relationships"),
        drafts,
        ws: ws.id,
        notes: [source, docId],
      };
    },
    async trashRelationshipSource() {
      const value = drafts[1].to;
      if (value.kind !== "note") throw new Error("No synthetic note");
      return ctx.docs.trash(workspace(), value.docId);
    },
    removeMissingRelationships() {
      return api.removeMissing(workspace(), type, options());
    },
    async changeRelationship(index: number, remove: boolean) {
      const ws = workspace();
      if (remove) {
        const current = saved.get(index);
        if (!current) throw new Error("No approved edge");
        return api.unlink(ws, current, options());
      }
      const value = await api.link(ws, drafts[index], options());
      if (value !== "cancelled") saved.set(index, value);
      return value;
    },
    async listRelationships(index: number, side: "from" | "to") {
      const row = drafts[index];
      const list = await api.list(
        workspace(),
        { type, key: row.key, side, endpoint: row[side] },
        options(),
      );
      return list.map((edge) => ({
        id: edge.id,
        type: edge.type,
        key: edge.key,
        from: edge.from,
        to: edge.to,
        workspaceId: edge.workspaceId,
        extensionId: edge.extensionId,
        missing: edge.missing,
      }));
    },
  };
}
