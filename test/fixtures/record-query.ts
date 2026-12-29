import type { PluginContext, RecordQuery, RecordPage, WorkspaceInfo } from "@hashieh-ext/api";

export function recordQueryFixture(ctx:PluginContext, workspace:()=>WorkspaceInfo) {
  return {
    async checkRecordQuery() {
      const ws=workspace(), api=ctx.records, type="sample";
      if(!ctx.env.supports("record-query"))throw new Error("Missing record queries");
      const opts={signal:new AbortController().signal};
      const fail=(err:{code:string})=>err.code;
      const key=api.allocateId(),suffix="صفحه "+key;
      for(const [color,amount] of [["green",0], ["blue",5], ["blue",7],["green",undefined]] as const) {
        const id=api.allocateId();
        const result=await api.create(ws,{type,id,values:{title:suffix,code:id,color,...(amount!==undefined?{amount}:{})}});
        if(result.status!=="ok")throw new Error("Cannot seed query");
      }
      const all:RecordPage=await api.query(ws,type,{first:1},opts);
      const following=await api.query(ws,type,{after:all.next,first:1});
      const filters:RecordQuery={first:2,search:{fields:["title"],text:suffix},measure:"amount",groupBy:"color",sort:{by:"amount",dir:"desc"}};
      const grouped=await api.query(ws,type,filters,opts).catch(fail);
      const test=typeof grouped==="string"?all:grouped;
      const row=test.items[0];
      const tail=typeof grouped==="string"?undefined:await api.query(ws,type,{...filters,after:grouped.next});
      if((await api.update(ws,row,{title:"Updated "+key})).status!=="ok")throw new Error("Query revision rejected");
      return {
        stable:all.snapshot===following.snapshot&&all.items[0].id<following.items[0].id,
        invalid:await api.query(ws,type,{first:51}).then(()=>"ok",fail),
        stale:await api.query(ws,type,{snapshot:all.snapshot}).then(()=>"ok",fail),
        result:typeof grouped==="string"?grouped:{
          total:grouped.total,groups:grouped.groups,measures:grouped.measures,
          amounts:[...grouped.items,...(tail?.items??[])].map(item=>item.values.amount??null),
          last:!tail?.next,
        },
      };
    },
  };
}
