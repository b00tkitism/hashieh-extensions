import type { ConfigureHost, PluginContext, RecordAccessScope, RecordData, RecordType, RuntimeRule, WorkspaceInfo } from "@hashieh-ext/api";

const rules: RuntimeRule[] = [
  {kind:"check",test:{field:"value",op:"gte",other:"minimum"},when:[{field:"minimum",op:"present"}]},
  {kind:"transition",field:"state",initial:[{to:"fresh"}],
    edges:[{from:"fresh",to:"fixed",roles:["owners"],when:[{field:"minimum",op:"present"}]}]},
  {kind:"approval",fields:["correction"],required:1,reviewers:["owners"]},
];
export const testScopes: RecordAccessScope[] = ["east", "west"].map(key => ({
  key, bindings: [{ native: "admin", role: "owners" }],
  ...(key==="east"&&{policies:[{type:"reading",rules}]}),
}));

const parcel: RecordType = {
  type: "parcelTree", version: 1,
  scope: {field: "area", inherit: true},
  hierarchy: {parent: "inside", order: "slot"},
  relationships: [{key:"maps",from:"record",fromType:"parcelTree",to:"record",toType:"parcelTree",cardinality:"one-to-many"}],
  fields: [
    {key:"area",kind:"text"},
    {key:"slot",kind:"number",required:true},
    {key:"inside",kind:"reference",targetType:"parcelTree"},
    {key:"label",kind:"text",required:true},
  ],
};
const reading: RecordType = {
  type: "reading", version: 1,
  scope: {field: "station",counters:[{key:"sample"},{key:"reading",maximum:4096}]},
  fields: [
    {key:"station",kind:"text",required:true},
    {key:"value",kind:"number",required:true},
    {key:"minimum",kind:"number"},
    {key:"state",kind:"choice",options:["fresh","fixed"],required:true},
    {key:"correction",kind:"text"},
  ],
};

export function configureScopedRecords(host: ConfigureHost) {
  host.registerRecordType?.(parcel);
  host.registerRecordType?.(reading);
}

export function scopedRecordsFixture(ctx:PluginContext, workspace:()=>WorkspaceInfo) {
  return {
    async exerciseScopes() {
      if (!ctx.env.supports("record-counters") || !ctx.env.supports("record-scopes") || !ctx.env.supports("record-inheritance") ||
          !ctx.env.supports("record-runtime-checks") || !ctx.env.supports("record-transitions") || !ctx.env.supports("record-guards"))
        return { status:"unsupported" };
      const api=ctx.records, ws=workspace();
      if (ws.kind!=="cloud") {
        return api.prepare(ws,reading.type).then(()=>({status:"unexpected"}),(e:{code:string})=>({status:e.code}));
      }
      for (const kind of [parcel,reading]) await api.prepare(ws,kind.type);
      const put=async (type:string, values:RecordData["values"])=>{
        const out=await api.create(ws,{type,id:api.allocateId(),values});
        if(out.status!=="ok")throw new Error("Synthetic creation failed");
        return out.record;
      };
      // A schema release can reopen the same workspace. Require monotonic
      // independent counters across that change as well as a fresh start.
      const last = new Map<string, number>();
      let afterPage: string | undefined;
      do {
        const previous = await api.query(ws, reading.type, {first:50, after:afterPage});
        for (const row of previous.items) {
          const key = row.values.station;
          const issued = row.counters?.sample;
          if (typeof key !== "string" || issued === undefined || issued !== row.counters?.reading)
            throw new Error("Missing authorized counter");
          last.set(key, Math.max(last.get(key) ?? 0, issued));
        }
        afterPage = previous.next;
      } while (afterPage);
      const eastNumber = (last.get("east") ?? 0) + 1;
      const westNumber = (last.get("west") ?? 0) + 1;
      const first=await put(reading.type,{state:"fresh",station:"east",value:12});
      const retry=await api.create(ws,{type:reading.type,id:first.id,values:{value:12,station:"east",state:"fresh"}});
      const second=await put(reading.type,{state:"fresh",station:"east",value:14});
      const west=await put(reading.type,{state:"fresh",station:"west",value:3});
      const counters = retry.status === "ok" && first.counters?.sample === eastNumber &&
        retry.record.counters?.reading === eastNumber &&
        second.counters?.sample === eastNumber + 1 && west.counters?.sample === westNumber;
      const denied=await put(reading.type,{state:"fresh",station:"absent",value:11})
        .then(()=>"unexpected",(e:{code:string})=>e.code);
      const fieldIssue=async (patch: RecordData["values"])=>{
        const out=await api.update(ws,first,patch);
        return out.status==="invalid"?out.issues.map(i=>[i.field,i.code]):out.status;
      };
      const policyChecks=[
        await fieldIssue({minimum:13}),
        await fieldIssue({state:"fixed"}),
        await fieldIssue({correction:"review"}),
        (await api.update(ws,first,{state:"fixed",minimum:10})).status,
        (await api.update(ws,west,{state:"fixed",minimum:12,correction:"local"})).status
      ];
      const root=await put(parcel.type,{area:"east",slot:1,label:"A"});
      const other=await put(parcel.type,{area:"west",slot:2,label:"B"});
      const child=await put(parcel.type,{inside:root.id,slot:1,label:"نمونه"});
      const leaf=await put(parcel.type,{inside:child.id,slot:1,label:"C"});
      const change=await api.hierarchy.move(ws,child,{parent:other.id,order:1});
      if(change.status!=="ok")throw new Error("Synthetic move failed");
      const chain=await api.hierarchy.ancestors(ws,leaf);
      const promoted=await api.hierarchy.move(ws,await api.get(ws,child),{parent:null,order:3,scope:"east"});
      if(promoted.status!=="ok")throw new Error("Synthetic promotion failed");
      const after=await api.get(ws,child);
      return {
        status:"ok",counters,denied,policyChecks,temperature:first.values.value,
        moved:chain.total===2 && chain.items[1].id===other.id,
        promoted:after.values.area==="east"&&!("inside" in after.values)
      };
    }
  };
}
