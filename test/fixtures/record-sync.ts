import type {
  PluginContext,
  RecordSync,
  RecordSyncAdvance,
  RecordSyncBinding,
  RecordSyncMapping,
  RecordSyncPoint,
  RecordSyncResult,
  RecordSyncSource,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordSyncFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const sync: RecordSync = ctx.records.sync;
  const opts = { signal: new AbortController().signal };
  let step: RecordSyncAdvance;
  let previous: RecordSyncPoint | null;
  let committed: Extract<RecordSyncResult, { status: "saved" }> | undefined;
  const channel = (): RecordSyncSource => ({
    type: step.type,
    source: step.source,
  });
  return {
    async beginRecordSync(source: string) {
      if (
        !ctx.env.supports("record-sync") ||
        !ctx.permissions.has("records.sync") ||
        !ctx.permissions.has("records.read") ||
        !ctx.permissions.has("records.write") ||
        !ctx.permissions.has("records.history")
      )
        throw new Error("Missing record sync capability");
      const ws = workspace();
      const scope: RecordSyncSource = { type: "sample", source };
      if (ws.kind !== "cloud") {
        return {
          local: true,
          result: await sync
            .checkpoint(ws, scope, opts)
            .catch((error: { code: string }) => error.code),
        };
      }
      previous = await sync.checkpoint(ws, scope, opts);
      const id = ctx.records.allocateId();
      const binding: RecordSyncBinding = {
        action: "create",
        id,
        externalId: "external-" + id,
        values: { title: "Checkpoint · همگام‌سازی", code: id, amount: 7 },
      };
      committed = undefined;
      step = {
        ...scope,
        cursor: "next-" + id,
        expected: previous?.version ?? null,
        binding,
      };
      return {
        local: false,
        id,
        source: scope.source,
        type: scope.type,
        externalId: binding.externalId,
        cursor: step.cursor,
      };
    },
    async advanceRecordSync() {
      const result: RecordSyncResult = await sync.advance(
        workspace(),
        step,
        opts,
      );
      if (result === "cancelled") return result;
      if (result.status === "saved") committed = result;
      return result.status;
    },
    async checkRecordSync() {
      const ws = workspace();
      const binding = step.binding;
      if (!binding) throw new Error("Missing binding");
      const scope = channel();
      const current: RecordSyncPoint | null = await sync.checkpoint(ws, scope);
      const byId: RecordSyncMapping | null = await sync.mapping(
        ws,
        { ...scope, id: binding.id },
        opts,
      );
      const byKey = await sync.mapping(ws, {
        ...scope,
        externalId: binding.externalId,
      });
      if (!committed)
        return {
          cancelled:
            !byId && !byKey && (current?.version ?? null) === step.expected,
        };
      if (!current || !byId || !byKey || !committed.mapping)
        throw new Error("Missing saved checkpoint");
      const history = await ctx.records.history(ws, scope.type, {
        id: binding.id,
      });
      if (history.status !== "page" || history.events.length !== 1)
        throw new Error("Unexpected record history");
      const [event] = history.events;
      const record = await ctx.records.get(ws, {
        type: scope.type,
        id: byId.id,
      });
      return {
        saved:
          current.cursor === step.cursor &&
          current.version === committed.point.version &&
          current.version !== step.expected,
        origin:
          current.origin === committed.point.origin &&
          current.origin === event?.origin &&
          (!previous || previous.origin === current.origin),
        operation:
          !!committed.operationId &&
          committed.operationId === event?.operationId,
        mapping:
          byId.externalId === binding.externalId &&
          byKey.id === binding.id &&
          byId.version === byKey.version &&
          byKey.version === committed.mapping.version,
        row: record.version === byId.version && record.values.amount === 7,
      };
    },
  };
}
