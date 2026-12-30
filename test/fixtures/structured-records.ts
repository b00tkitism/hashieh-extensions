import { configureScopedRecords, scopedRecordsFixture, testScopes } from "./record-scopes.js";
import { ruleSchema } from "./record-rules.js";
import type { ConfigureHost, PluginContext, RecordCustomFields, RecordType, RecordPolicy, RecordEnrollment, RecordAction,RecordRoleBinding, StructuredRecords, WorkspaceInfo } from "@hashieh-ext/api";

declare const __RECORD_CUSTOM_FIELDS__: boolean;
const workspaceFields = typeof __RECORD_CUSTOM_FIELDS__ !== "undefined" && __RECORD_CUSTOM_FIELDS__;

const spec:RecordType={
  ...(workspaceFields ? { customizable: true } : {}),
  type:"sample",
  version:1,
  sequence:true,
  fields:[
    {key:"title",kind:"text",required:true},
    {key:"code",kind:"text",unique:true,required:true},
    {key:"color",kind:"choice",options:["green","blue"]},
    {key:"amount",kind:"number"},
    {key:"asset",kind:"attachment"},
    {key:"parentRef",kind:"reference",targetType:"sample"},
    {key:"reviewed",kind:"boolean",read:"admin",write:"admin"},
  ],
};
export function configureRecords(host: ConfigureHost){
  host.registerRecordType?.(spec);
  host.registerRecordType?.(ruleSchema);
  configureScopedRecords(host);
}

export function structuredRecordsFixture(ctx:PluginContext, workspace:()=>WorkspaceInfo) {
  const records:StructuredRecords=ctx.records;
  const actions:RecordAction[]=["view","create","change","delete","administer","approve","export","share","automate","notify","history"];
  const bindings:RecordRoleBinding[]=[{role:"owners",native:"admin"},{role:"guests",native:"viewer"},{role:"reviewers",native:"editor"}];
  const policy:RecordPolicy={
    enabled:true,roles:[{key:"owners",actions},{key:"guests",actions:["view"]},{key:"reviewers",actions:["view","approve"]}],
    offline:[{type:spec.type,fields:["title"],seconds:120}],
    scopes:testScopes,bindings,restrictions:[{type:spec.type,field:"reviewed",roles:["owners"]}]
  };
  return {
    ...scopedRecordsFixture(ctx, workspace),
    ...(workspaceFields ? {
      async seedCustomFields() {
        if (!ctx.env.supports("record-custom-fields")) throw new Error("Missing feature");
        await records.prepare(workspace(), spec.type);
        const id = records.allocateId();
        const saved = await records.create(workspace(), {
          type: spec.type, id, values: { title: "initial", code: id },
        });
        if (saved.status !== "ok") throw new Error("Missing seed");
        return saved.record;
      },
      async reviewCustomFields(expected: string, fields: RecordCustomFields["fields"]) {
        const accepted = await records.authorize(workspace(), {
          expected, policy, customFields: [{ type: spec.type, version: 2, fields }],
        });
        return accepted === "cancelled" ? accepted : accepted.policyVersion;
      },
      async migrateCustomFields() {
        const preview = await records.previewMigration(workspace(), spec.type, { fromVersion: 1 });
        try {
          return await preview.apply();
        } finally {
          preview.dispose();
        }
      },
      loadCustomFields: () => records.loadFields(workspace(), spec.type),
      async readCustomFields(id: string) {
        const row = await records.get(workspace(), { type: spec.type, id });
        return { values: row.values, version: row.version };
      },
      async editCustomFields(id: string, changes: Record<string, string | number>) {
        const current = await records.get(workspace(), { type: spec.type, id });
        return (await records.update(workspace(), current, changes)).status;
      },
    } : {}),
    async recordPolicyVersion(){
      const current:RecordEnrollment|null=await records.policy(workspace());
      return current?.policyVersion??null;
    },
    async approveRecordAccess(expected:string|null){
      const value=await records.authorize(workspace(),{expected,policy});
      if(value==="cancelled")return value;
      const snapshot=await records.policyRevision(workspace(),value.policyVersion);
      if(!snapshot || snapshot.previous!==expected || snapshot.current.policyVersion!==value.policyVersion ||
        !snapshot.current.policy.scopes?.some(s=>s.key==="east"&&s.policies?.some(p=>p.type==="reading"&&p.rules.length===3)))
        throw new Error("Missing reviewed policy revision");
      return value.policyVersion;
    },
    structuredSupported:()=>ctx.env.supports("record-access") && ctx.permissions.has("records.authorize") && ctx.permissions.has("records.export") && ctx.permissions.has("records.files.read") && ctx.permissions.has("records.files.write") && ctx.env.supports("structured-records") &&
      ctx.permissions.has("records.read") && ctx.permissions.has("records.write") &&
      ctx.permissions.has("records.manage"),
    async runStructuredRecords() {
      const ws=workspace();
      const id=records.allocateId(), another=records.allocateId();
      const schema=await records.prepare(ws,spec.type);
      await records.prepare(ws,ruleSchema.type);
      await records.prepare(ws,"outlineTree");
      const opts={signal:new AbortController().signal};
      const draft={type:spec.type,id,values:{title:"نمونه",code:id,amount:0,reviewed:false,color:"green"}};
      const issues=records.validate(spec.type,{code:id,color:"orange",amount:"x"});
      const invalid=await records.create(ws,{...draft,values:{...draft.values,color:"orange"}});
      const [a,b]=await Promise.all([
        records.create(ws,draft,opts),
        records.create(ws,{...draft,id:another},opts),
      ]);
      if(a.status===b.status)throw new Error("Broken uniqueness "+a.status);
      const created=a.status==="ok"?a:b;
      const duplicate=b.status==="invalid"?b:a;
      if(created.status!=="ok"||duplicate.status!=="invalid")throw new Error("Missing record");
      const nextId=created.record.id===id?another:id;
      const next=await records.create(ws,{...draft,id:nextId,values:{...draft.values,code:another}});
      if(next.status!=="ok")throw new Error("Unexpected duplicate");
      const {record:first}=created;
      const edit=await records.update(ws,first,{color:"blue",amount:null},opts);
      if(edit.status!=="ok")throw new Error("Update failed");
      const stale=await records.update(ws,first,{title:"Stale"}).then(()=>"accepted",(error:{code:string})=>error.code);
      const reloaded=await records.get(ws,first,opts);
      return {
        schema, issues,invalid, duplicate, stale,
        updated:reloaded.version===edit.record.version && edit.record.version!==first.version,
        retained:reloaded.id===first.id && reloaded.values.code===id && reloaded.values.title==="نمونه" && reloaded.values.reviewed===false,
        cleared:!("amount" in reloaded.values),color:reloaded.values.color,first:first.sequence,second:next.record.sequence,
      };
    },
  };
}
