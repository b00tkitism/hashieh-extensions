import type {
  GlobalSearchReference,
  PluginContext,
  RecordValues,
  ResultRegistration,
  StructuredReference,
  WorkspaceInfo,
} from "@hashieh-ext/api";

// The two definitions already belong to this synthetic consumer.
export function liveReferencesFixture(ctx: PluginContext, workspace: () => WorkspaceInfo) {
  let source: ResultRegistration | undefined;
  let selected = 0;
  let refs: StructuredReference[] = [];
  let items: GlobalSearchReference[] = [];
  const records = ctx.records;
  async function refresh() {
    items = await Promise.all(refs.map(async reference => ({
      id: reference.type,
      version: (await records.get(workspace(), reference)).version,
      reference,
      actions: [{ id: "select", label: "Select" }],
    })));
    source?.invalidate();
  }
  async function followReferences(targets: StructuredReference[]) {
    refs = targets;
    await refresh();
    source = ctx.search.registerResultProvider({
      id: "reference-test", label: "Record references",
      provide: ({ query }) => ({ items: query === "live" ? items : [] }),
      run() { selected++; },
    });
  }
  return {
    followReferences,
    async enableRecordReferences() {
      if (!ctx.env.supports("record-references-live"))
        throw new Error("Missing structured record projections");
      const ws = workspace();
      const create = async (type: string, values: RecordValues) => {
        await records.prepare(ws, type);
        const id = records.allocateId();
        if ((await records.create(ws, { type, id, values })).status !== "ok")
          throw new Error("Cannot seed reference");
        return { kind: "structured" as const, type, id };
      };
      const code = records.allocateId();
      await followReferences([
        { ...await create("sample", { title: "بازدید", code }), titleField: "title", previewField: "code" },
        { ...await create("outlineTree", { label: "Site", rank: 1 }), titleField: "label" },
      ]);
      return { refs, code };
    },
    selectedReferences: () => selected,
    refreshReferences: refresh,
    stopReferences: () => source?.dispose(),
    async renameReference() {
      const current = await records.get(workspace(), refs[1]);
      return (await records.update(workspace(), current, { label: "Updated site" })).status;
    },
    async restrictReference() {
      const ws = workspace();
      const current = await records.policy(ws);
      if (!current) throw new Error("Expected a disposable enrollment");
      return records.authorize(ws, {
        expected: current.policyVersion,
        policy: {
          ...current.policy,
          restrictions: [...current.policy.restrictions, { type: "sample", field: "code", roles: ["owners"] }],
        },
      }).then(value => value === "cancelled" ? value : value.policyVersion);
    },
  };
}
