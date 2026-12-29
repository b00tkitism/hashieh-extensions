import type {
  Database,
  DatabaseViewChange,
  PluginContext,
  SavedDatabaseView,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function databaseSettingsFixture(ctx: PluginContext, workspace: () => WorkspaceInfo) {
  async function inspect<T>(id:string, read:(db:Database)=>T) {
    const doc=await ctx.docs.get(workspace(),id,{requireContent:true});
    try{
      const block=doc.blocks().find(b=>b.flavour==="affine:database");
      if(!block) throw new Error("Missing database");
      return read(doc.database(block.id));
    }finally{doc.dispose();}
  }
  async function change<T>(id:string,block:string,run:(db:Database)=>T) {
    let result:T | undefined;
    await ctx.docs.edit(workspace(),id,doc=>{result=run(doc.database(block));});
    return result;
  }
  return {
    savedViewsSupported:()=>ctx.env.supports("saved-database-views")&&
      ctx.env.supports("database-layout")&&ctx.env.supports("database-grouping")&&
      ctx.env.supports("database-sorting")&&ctx.env.supports("database-filters")&&ctx.permissions.has("notes.read")&&
      ctx.permissions.has("workspace.write"),
    async createViewTest() {
      const id=await ctx.docs.create(workspace(),{
        title:"View order · کارها",
        blocks:[{flavour:"affine:database",props:{
          title:"Planning",
          columns:[
            {id:"count",name:"Points",type:"number"},
            {id:"stage",name:"Stage",type:"select",options:["Open","Done"]},
            {id:"due",name:"Due",type:"date"},
          ],
          views:[{type:"table",name:"First"},{type:"kanban",name:"Next",groupBy:"Stage"}],
          rows:[
            {title:"Zebra",Points:4,Stage:"Open"},
            {title:"Apple",Points:4,Stage:"Done"},
            {title:"Melon",Points:9,Stage:"Open"}
          ],
        }}],
      });
      return inspect(id,db=>({id,block:db.id,tabs:db.views().map(v=>v.id)}));
    },
    viewTestState:(id:string)=>inspect(id,db=>({
      views:db.views().map((v):SavedDatabaseView=>db.viewSettings(v.id)),
      manual:db.rows().map(row=>row.title),
    })),
    changeViewTest(id:string,block:string,view:string,patch:DatabaseViewChange){
      return change(id,block,db=>db.updateView(view,patch));
    },
    cloneViewTest(id:string,block:string,view:string,version:string){
      return change(id,block,db=>db.copyView(view,{version,name:"جدید",before:null}));
    },
  };
}
