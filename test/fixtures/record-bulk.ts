import type {
  PluginContext,
  RecordBulk,
  RecordBulkChange,
  RecordBulkItem,
  RecordBulkOptions,
  RecordBulkOutcome,
  RecordBulkPreview,
  RecordBulkProgress,
  RecordBulkResult,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordBulkFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const bulk: RecordBulk = ctx.records;
  let changes: RecordBulkChange[] = [];
  let preview: RecordBulkPreview | undefined;
  let outcome: RecordBulkOutcome | undefined;
  let pending: Promise<string> | undefined;
  const progress: RecordBulkProgress[] = [];
  const opts = (): RecordBulkOptions => ({
    signal: new AbortController().signal,
    onProgress({ stage, completed, total }: RecordBulkProgress) {
      progress.push({ stage, completed, total });
    },
  });
  const item = (row: RecordBulkItem | RecordBulkResult) => ({
    index: row.index,
    type: row.type,
    id: row.id,
    action: row.action,
    fields: row.fields,
    status: row.status,
    issues: row.issues,
  });
  async function complete(request: Promise<RecordBulkOutcome>) {
    try {
      const answer = await request;
      outcome?.dispose();
      outcome = answer;
      return answer.status;
    } catch (error) {
      return (error as { code?: string }).code ?? "error";
    }
  }
  return {
    recordBulkSupported: () =>
      ctx.env.supports("record-bulk") &&
      ctx.permissions.has("records.read") &&
      ctx.permissions.has("records.write"),
    async previewRecordBulk() {
      preview?.dispose();
      progress.length = 0;
      const ws = workspace();
      if (!changes.length) {
        const type = "sample";
        const id = ctx.records.allocateId();
        const created = await ctx.records.create(ws, {
          type,
          id,
          values: {
            code: id,
            title: "Before · پیش",
            amount: 3,
            color: "green",
          },
        });
        if (created.status !== "ok")
          throw new Error("Initial value unavailable");
        const second = ctx.records.allocateId();
        changes = [
          {
            action: "update",
            id,
            type,
            version: created.record.version,
            values: { title: "After · پس", amount: null, color: "blue" },
          },
          {
            action: "create",
            id: second,
            type,
            values: { code: second, title: "Added · تازه" },
          },
          {
            action: "create",
            id: ctx.records.allocateId(),
            type,
            values: {
              code: "invalid",
              title: "Omit from review",
              color: "orange",
            },
          },
        ];
      }
      preview = await bulk.previewBulk(ws, changes, opts());
      return { items: preview.items.map(item), progress };
    },
    startRecordBulk(undo: boolean) {
      const request = undo ? outcome?.undo?.(opts()) : preview?.apply(opts());
      if (!request) throw new Error("Missing record preview");
      pending = complete(request);
    },
    async recordBulkResult() {
      const status = await pending;
      const [old, added] = changes;
      if (!old || !added) throw new Error("Missing record identities");
      const first = await ctx.records.get(workspace(), old);
      const second = await ctx.records.get(workspace(), added).then(
        (row) => row.values.title,
        (error: { code: string }) => error.code,
      );
      return {
        status,
        progress,
        values: first.values,
        second,
        undo: !!outcome?.undo,
        items: outcome?.items.map((row: RecordBulkResult) => ({
          ...item(row),
          code: row.code,
        })),
      };
    },
    closeRecordBulk() {
      preview?.dispose();
      outcome?.dispose();
      preview = undefined;
      outcome = undefined;
      pending = undefined;
      changes = [];
      progress.length = 0;
    },
  };
}
