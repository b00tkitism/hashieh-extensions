import type { PluginContext, RecordEvent, RecordQueryChange, RecordSubscription, WorkspaceInfo } from "@hashieh-ext/api";

export function recordHistoryFixture(ctx:PluginContext, workspace:()=>WorkspaceInfo) {
 const type="sample";
 const api=ctx.records;
 const events:RecordEvent[]=[];
 const updates:RecordQueryChange[]=[];
 let stream:RecordSubscription|undefined;
 let view:RecordSubscription|undefined;
 let id:string;
 let start:string;
 const status=(e:{code:string})=>e.code;
 return {
  async beginRecordWatch(){
   const ws=workspace();
   if(!ctx.env.supports("record-history")||!ctx.env.supports("record-subscriptions")||!ctx.permissions.has("records.history"))throw new Error("Missing history");
   id=api.allocateId();
   const local=ws.kind!=="cloud";
   view=api.watchQuery(ws,type,local?{first:5}:{first:2,filters:[{op:"eq",field:"code",value:id}],groupBy:"color",measure:"amount"},value=>{updates.push(value)});
   if(local)return {local,history:await api.history(ws,type,{id}).catch(status)};
   const anchor=await api.history(ws,type,{id,tail:true});
   if(anchor.status!=="page"||anchor.events.length)throw new Error("Expected an empty anchor");
   start=anchor.cursor;
   stream=api.subscribe(ws,type,{id,after:start},page=>{events.push(...page.events)});
   stream.mute(true);
   return {local,id,muted:stream.muted};
  },
  recordStreamState(){
   return {queries:updates.length,count:updates.at(-1)?.page.total,average:updates.at(-1)?.page.measures?.average,
     changed:updates.at(-1)?.changed,removed:updates.at(-1)?.removed,
     events:events.map(e=>e.action),current:!!stream?.cursor&&stream.cursor!==start};
  },
  async changeWatchedRecord(){
   const ws=workspace();
   const result=await api.create(ws,{type,id,values:{code:id,title:"اول",color:"blue",amount:5}});
   if(result.status!=="ok")throw new Error("Expected creation");
   const changed=await api.update(ws,result.record,{title:"دوم",amount:7});
   if(changed.status!=="ok")throw new Error("Expected update");
   const first=await api.history(ws,type,{id,after:start,first:1});
   if(first.status!=="page"||!first.more||!first.events[0].after)throw new Error("Missing first page");
   const stale=await api.update(ws,first.events[0].after,{title:"history"}).then(()=>"ok",status);
   const second=await api.history(ws,type,{id,after:first.cursor,first:2},{signal:new AbortController().signal});
   if(second.status!=="page"||second.more)throw new Error("Missing second page");
   const gap=await api.history(ws,type,{after:first.cursor});
   const event=second.events[0];
   return {stale,gap:gap.status,from:event.before?.values.title,to:event.after?.values.title,
     actor:!!event.actor,at:event.at>0,ids:event.id===id&&event.type===type&&event.eventId!==first.events[0].eventId&&!!event.operationId};
  },
  continueRecordWatch(){stream?.mute(false)},
  async resumeRecordWatch(){
   const after=stream!.cursor;
   if(!after)throw new Error("No saved position");
   stream!.dispose();
   const stopped=await stream!.closed;
   stream=api.subscribe(workspace(),type,{id,after},page=>{events.push(...page.events)});
   const row=await api.get(workspace(),{type,id});
   const changed=await api.update(workspace(),row,{code:api.allocateId()});
   return {stopped,status:changed.status};
  },
  async stopRecordWatch(){
   stream?.dispose();
   view?.dispose();
   return {events:await stream?.closed,view:await view?.closed};
  },
 };
}
