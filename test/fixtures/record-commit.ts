import type {
  PluginContext,
  RecordCommit,
  RecordTransaction,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordCommitFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api = ctx.records;
  let plan: RecordTransaction;
  let reply: Promise<RecordCommit | "cancelled" | string>;
  let first: string;
  let second: string;
  const fail = (e: { code: string }) => e.code;
  const receipt = () =>
    api.receipt(workspace(), { type: "sample", retryKey: plan.retryKey });
  return {
    prepareAtomic() {
      if (!ctx.env.supports("record-transactions"))
        throw new Error("Missing atomic records");
      first = api.allocateId();
      second = api.allocateId();
      plan = {
        retryKey: api.allocateRetryKey(),
        origin: api.allocateId(),
        changes: [
          {
            action: "create",
            type: "sample",
            id: first,
            values: { code: first, title: "همه با هم", amount: 0 },
          },
          {
            action: "create",
            type: "linked",
            id: second,
            values: { name: "Second", stage: "open" },
          },
        ],
      };
      return { first, second, key: plan.retryKey };
    },
    dispatchAtomic() {
      reply = api
        .commit(workspace(), plan, { signal: new AbortController().signal })
        .catch(fail);
    },
    finishAtomic: () => reply,
    async atomicReceipt() {
      const result = await receipt();
      if (result?.status !== "committed") return result;
      const again = await api.commit(workspace(), plan);
      const altered = await api
        .commit(workspace(), { ...plan, origin: api.allocateId() })
        .then(() => "ok", fail);
      return {
        saved: result.items.map((r) => r.id),
        operation: result.operationId,
        same:
          again !== "cancelled" &&
          again.status === "committed" &&
          again.operationId === result.operationId,
        current: await Promise.all(
          result.items.map(
            async (item) =>
              item.version === (await api.get(workspace(), item)).version,
          ),
        ),
        altered,
      };
    },
  };
}
