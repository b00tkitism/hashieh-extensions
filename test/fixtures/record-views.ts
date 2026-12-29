import type {
  PluginContext,
  RecordViewDefinition,
  RecordViewDraft,
  RecordViewLink,
  RecordViews,
  SavedRecordView,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordViewsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const views: RecordViews = ctx.records.views;
  let latest: SavedRecordView | undefined;
  let title: string;
  const opts = () => ({ signal: new AbortController().signal });
  const list = () => views.list(workspace(), "sample", opts());
  return {
    async seedRecordViews() {
      const ws = workspace();
      title = "Views · " + ctx.records.allocateId();
      for (const [color, amount] of [
        ["green", 7],
        ["blue", 32],
      ] as const) {
        const id = ctx.records.allocateId();
        const result = await ctx.records.create(
          ws,
          { type: "sample", id, values: { code: id, title, color, amount } },
          opts(),
        );
        if (result.status !== "ok") throw new Error("Cannot seed views");
      }
      return {
        cloud: ws.kind === "cloud",
        enabled:
          ctx.env.supports("record-views") &&
          ctx.permissions.has("records.share"),
      };
    },
    listRecordViews: list,
    async saveRecordView(shared: boolean, update: boolean) {
      const visibility = shared ? "shared" : "private";
      const others = await list();
      const definition: RecordViewDefinition = {
        visibility,
        name: update
          ? "Updated · جدید"
          : shared
            ? "Shared · تیم"
            : "Personal · من",
        default: !others.some(
          (view) =>
            view.definition.visibility === visibility &&
            view.definition.default &&
            (!update || view.link !== latest?.link),
        ),
        layout: shared ? "board" : update ? "list" : "cards",
        columns: update ? ["title", "amount"] : ["title", "color"],
        query: shared
          ? {
              filters: [{ field: "title", op: "eq", value: title }],
              groupBy: "color",
              sort: { by: "amount", dir: "desc" },
              measure: "amount",
            }
          : {},
      };
      const draft: RecordViewDraft =
        update && latest
          ? { definition, link: latest.link, expected: latest.version }
          : { definition };
      const saved = await views.save(workspace(), "sample", draft, opts());
      if (saved !== "cancelled") latest = saved;
      return saved;
    },
    async readRecordView(link: RecordViewLink) {
      const value: SavedRecordView = await views.get(workspace(), link, opts());
      const { definition: d } = value;
      return {
        name: d.name,
        columns: d.columns,
        visibility: d.visibility,
        layout: d.layout,
        query: d.query,
        default: d.default,
      };
    },
    openRecordView(
      link: RecordViewLink,
      expected?: string,
      after?: string,
      snapshot?: string,
    ) {
      return views.open(workspace(), link, {
        first: 1,
        expected,
        after,
        snapshot,
        ...opts(),
      });
    },
    async removeRecordView() {
      if (!latest) throw new Error("Save a view first");
      return views.remove(workspace(), latest, opts());
    },
  };
}
