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
    async prepareMixed() {
      if (!ctx.env.supports("record-mixed-transactions") ||
          !ctx.permissions.has("records.share") || !ctx.permissions.has("records.delete"))
        throw new Error("Missing mixed records grant");
      const ws = workspace();
      const type = "parcelTree";
      const allocate = async (label: string, parent?: string) => {
        const created = await api.create(ws, {
          type, id: api.allocateId(),
          values: {label, slot: 1, ...(parent ? {inside:parent} : {area:"east"})},
        });
        if (created.status !== "ok") throw new Error("Missing mixed review fixture");
        const {id,version} = created.record;
        return {id,type,version};
      };
      const previous = await allocate("Retired bin");
      const child = await allocate("Held sample",previous.id);
      const next = api.allocateId();
      plan = {
        retryKey: api.allocateRetryKey(),
        changes: [
          {action:"remove", ...previous},
          {action:"create",type,id:next,values:{area:"west",slot:2,label:"New bin"}},
          {action:"move",...child,destination:{parent:next,order:3}},
        ],
        relationships: [
          {action:"link",type,key:"maps",from:{type,id:next,version:null},to:child},
        ],
      };
      return {from:previous.id,to:next,child:child.id};
    },
    async mixedReceipt() {
      const ws=workspace(), type="parcelTree";
      const result=await api.receipt(ws,{type,retryKey:plan.retryKey});
      if(!result || result.status!=="committed") return result;
      const [old,root,child]=result.items;
      const again=await api.commit(ws,plan);
      const parent=await api.hierarchy.ancestors(ws,child);
      const edges=await api.relationships.list(ws,{type,key:"maps",side:"from",endpoint:{kind:"record",id:root.id,type}});
      return {
        removed:old.removed===true && await api.get(ws,old).then(()=>false,()=>true),
        receipt:again!=="cancelled" && again.status==="committed" &&
          again.operationId===result.operationId && again.items[0].removed===true &&
          again.relationships?.[0].id===result.relationships?.[0].id,
        parent:parent.total===1 && parent.items[0].id===root.id,
        linked:edges.length===1 && edges[0].id===result.relationships?.[0].id &&
          edges[0].to.kind==="record" && edges[0].to.id===child.id,
      };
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
