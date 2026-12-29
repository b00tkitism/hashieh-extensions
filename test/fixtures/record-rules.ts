import type { PluginContext, RecordType, RecordRule, RecordValues, WorkspaceInfo } from "@hashieh-ext/api";

const rules:RecordRule[]=[
  {kind:"transition",field:"stage",initial:["open"],edges:[{from:"open",to:"closed",role:"admin"}]},
  {kind:"requiredIf",field:"size",when:"stage",equals:"closed"},
  {kind:"related",field:"source",targetField:"stage",oneOf:["open"]},
];
export const ruleSchema:RecordType={
  type:"linked",version:1,
  fields:[
    {key:"name",kind:"text",required:true},
    {key:"stage",kind:"choice",options:["open","closed"],required:true},
    {key:"source",kind:"reference",targetType:"linked"},
    {key:"size",kind:"number"},
  ],
  checks:{version:1,rules}
};
export function recordRulesFixture(ctx:PluginContext, workspace:()=>WorkspaceInfo) {
  return {
    async checkRuleChanges(){
      if(!ctx.env.supports("record-rules")||!ctx.env.supports("record-references"))throw new Error("Missing record rules");
      const ws=workspace(), api=ctx.records, type=ruleSchema.type;
      const create=(values:RecordValues)=>api.create(ws,{type,id:api.allocateId(),values});
      const draft={name:"منبع",stage:"open"};
      const parent=await create(draft);
      if(parent.status!=="ok")throw new Error("Rejected the first row");
      const p=parent.record;
      const initial=api.validate(type,{...draft,stage:"closed",size:0});
      const missing=await create({...draft,source:api.allocateId()});
      const distinct=await api.update(ws,p,{source:p.id});
      const child=await create({...draft,name:"پیوند",source:p.id,size:2});
      if(child.status!=="ok")throw new Error("Rejected link");
      const linked=ws.kind==="cloud"?await api.query(ws,type,{filters:[{field:"source",op:"eq",value:p.id}],groupBy:"source",measure:"size"}):undefined;
      const required=await api.update(ws,p,{stage:"closed"});
      const transition=await api.update(ws,p,{stage:"closed",size:0,name:"تغییر نام"});
      if(transition.status!=="ok")throw new Error("Rejected transition");
      const retained=(await api.get(ws,child.record)).values.source===p.id;
      const back=await api.update(ws,transition.record,{stage:"open"});
      const changed=await api.update(ws,child.record,{size:9});
      const detached=await api.update(ws,child.record,{source:null,size:10});
      return {initial,missing,distinct,required,retained,back,changed,
        detached:detached.status==="ok"&&!("source" in detached.record.values),
        inverse:!linked||(linked.total===1&&linked.groups?.[0].key===p.id&&linked.measures?.sum===2&&linked.items[0].id===child.record.id)};
    }
  };
}
