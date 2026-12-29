import type { CollectionFilter, PluginContext, TypedPropertyField, TypedPropertyType, TypedPropertyValues, WorkspaceInfo } from "@hashieh-ext/api";

export function typedPropertiesFixture(ctx: PluginContext, workspace: () => WorkspaceInfo) {
  const properties = ctx.properties;
  const phaseDefinition = {
    key: "qa-phase",
    type: "select",
    name: "Stage",
    options: [{id:"draft",name:"Draft"},{id:"done",name:"Done"}],
    show:"always-show",
  } as const;

  return {
    async typedExample() {
      if (!ctx.env.supports("typed-properties")) throw new Error("Missing typed properties");
      return ctx.docs.create(workspace(),{title:"Typed properties · ویژگی‌ها"});
    },
    async typedExamplePhase(id:string) {
      const ws=workspace();
      const page = await properties.layout(ws,{limit:100});
      const field = page.items.find(row => row.name === "QA مرحله" && row.type==="select");
      if (!field || field.type !== "select") throw new Error("Missing phase");
      return (await properties.readTyped(ws,id,{...field,type:"select"})).value?.optionId;
    },
    async typedExampleCheck(id:string) {
      const ws=workspace();
      const phase=await properties.defineTyped(ws,phaseDefinition);
      const groups=await properties.defineTyped(ws,{...phaseDefinition,key:"qa-groups",type:"multiSelect",name:"QA groups"});
      const period=await properties.defineTyped(ws,{key:"qa-period",type:"dateRange",name:"QA period",show:"always-show"});
      const elapsed=await properties.defineTyped(ws,{key:"qa-time",type:"duration",name:"QA elapsed",show:"always-show"});
      const address=await properties.defineTyped(ws,{key:"qa-url",type:"url",name:"QA URL",show:"always-show"});
      const set = async <K extends TypedPropertyType>(field:TypedPropertyField<K>,value:TypedPropertyValues[K]) => {
        const before=await properties.readTyped(ws,id,field);
        const saved=await properties.writeTyped(ws,id,field,{expected:before.version,value});
        const read=await properties.readTyped(ws,id,field);
        if (!read.value || read.version!==saved.version || read.missing) throw new Error("Value was lost for "+field.type);
        return read.value;
      };
      const values = {
        phase:await set(phase,{optionId:"draft"}),
        groups:await set(groups,{optionIds:["done","draft"]}),
        period:await set(period,{start:"2024-02-29",end:"2024-03-01"}),
        elapsed:await set(elapsed,{milliseconds:0}),
        address:await set(address,{url:"https://example.invalid/یادداشت?a=1,2"}),
      };
      const collection=await ctx.collections.create(ws,{name:"Typed · ویژگی‌ها"});
      const filters:CollectionFilter[]=[
        {type:"property",key:phase.id,method:"is",value:"draft"},
        {type:"property",key:groups.id,method:"include-all",value:"draft,done"},
        {type:"property",key:period.id,method:"between",value:"2024-03-01,2024-03-31"},
        {type:"property",key:elapsed.id,method:"≤",value:"0"},
        {type:"property",key:address.id,method:"is",value:values.address.url},
      ];
      let person=false;
      if(ws.kind==="cloud"){
        const member=(await ctx.people.search(ws,{limit:1})).items[0];
        if(!member)throw new Error("Missing test member");
        const owner=await properties.defineTyped(ws,{key:"qa-person",type:"person",name:"QA person",show:"always-show"});
        person=(await set(owner,{personId:member.id})).personId===member.id;
        filters.push({type:"property",key:owner.id,method:"include",value:member.id});
      }
      const rules=await ctx.collections.updateRules(ws,await ctx.collections.rules(ws,collection),filters);
      const renamed=await properties.renameTyped(ws,phase,{name:"QA مرحله",options:[{id:"draft",name:"پیش‌نویس"}]});
      if(renamed.id!==phase.id || renamed.options?.[0]?.id!=="draft")throw new Error("Lost stable IDs");
      const current=await ctx.collections.rules(ws,collection);
      const results=await ctx.collections.preview(ws,collection,current.filters,{limit:100});
      return {values,person,matched:results.items.includes(id),unchanged:rules.version===current.version,phase:renamed.options[0].name};
    },
  };
}
