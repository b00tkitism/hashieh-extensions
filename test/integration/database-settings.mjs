import assert from "node:assert/strict";

export async function testDatabaseSettings(page,expect,mobile,fa) {
  assert(await page.evaluate(()=>capabilityFixture.savedViewsSupported()));
  const cloud=await page.evaluate(()=>capabilityFixture.workspace().kind==="cloud");
  const ready=ids=>expect.poll(()=>page.evaluate(ids=>capabilityFixture.containsNotes(ids),ids),{timeout:30000}).toBe(true);
  if(cloud)await ready([]);
  const {id,block,tabs:[table,board]}=await page.evaluate(()=>capabilityFixture.createViewTest());
  if(cloud)await ready([id]);
  const read=()=>page.evaluate(id=>capabilityFixture.viewTestState(id),id);
  const update=(view,patch)=>page.evaluate(args=>capabilityFixture.changeViewTest(...args).then(()=>"ok",e=>e.code),[id,block,view,patch]);
  const original=await read();
  assert.deepEqual(original.manual,["Zebra","Apple","Melon"]);
  assert.deepEqual(original.views.map(v=>v.name),["First","Next"]);
  const initial=original.views[0].version;
  const sort=[{columnId:"count",direction:"desc"},{columnId:"title",direction:"asc"}];
  assert.equal(await update(table,{name:"امتیاز",version:initial,sort,before:null}),"ok");
  assert.equal(await update(table,{name:"Stale",version:initial}),"stale");
  const moved=await read();
  assert.deepEqual(moved.views.map(v=>v.id),[board,table]);
  assert.deepEqual(moved.views[1].sort,sort);
  assert.equal(moved.views[1].name,"امتیاز");
  const cloned=await page.evaluate(args=>capabilityFixture.cloneViewTest(...args),[id,block,table,moved.views[1].version]);
  assert(cloned && cloned!==table);
  const copies=await read();
  assert.deepEqual(copies.views[2].sort,sort);
  assert.equal(await update(table,{version:copies.views[1].version,before:board}),"ok");
  const first=(await read()).views[0];
  assert.equal(first.id,table);
  await page.evaluate(id=>capabilityFixture.goToNote(id),id);
  const database=page.locator('editor-host [data-block-id="'+block+'"]').first();
  const labels=database.locator('[data-testid="title"]');
  const displayed=async()=>await labels.evaluateAll(list=>list.map(el=>el.textContent.trim()).filter(Boolean).map(s=>s.match(/Zebra|Melon|Apple/)?.[0]).filter(Boolean));
  await expect(database).toBeVisible({timeout:20000});
  await expect.poll(displayed,{timeout:15000}).toEqual(["Melon","Apple","Zebra"]);
  const current=(await read()).views[0];
  assert.equal(await update(table,{version:current.version,sort:[]}),"ok");
  await expect.poll(displayed,{timeout:15000}).toEqual(original.manual);
  const filter={mode:"all",conditions:[
    {columnId:"due",operator:"empty"},
    {mode:"any",conditions:[
      {columnId:"title",operator:"startsWith",value:"Ze"},
      {columnId:"count",operator:"greaterThan",value:5}
    ]}
  ]};
  const item=async()=>(await read()).views[0];
  assert.equal(await update(table,{version:(await item()).version,filter}),"ok");
  assert.deepEqual((await item()).filter,filter);
  await expect.poll(displayed,{timeout:12000}).toEqual(["Zebra","Melon"]);
  const relative={mode:"all",conditions:[
    {columnId:"due",operator:"before",value:{daysFromToday:1}}
  ]};
  assert.equal(await update(table,{version:(await item()).version,filter:relative}),"ok");
  assert.deepEqual((await item()).filter,relative);
  await expect.poll(displayed,{timeout:12000}).toEqual([]);
  assert.equal(await update(table,{version:(await item()).version,filter:{mode:"all",conditions:[]}}),"ok");
  await expect.poll(displayed,{timeout:12000}).toEqual(original.manual);
  const layout={order:["count","title","stage","due"],columns:[
    {id:"count",width:310,statistic:"sum"},
    {id:"due",visible:false}
  ]};
  assert.equal(await update(table,{version:(await item()).version,layout}),"ok");
  const row=database.locator("data-view-table-row,mobile-table-row").first();
  const cells=()=>row.locator("dv-table-view-cell-container,mobile-table-cell").evaluateAll(fields=>fields.map(el=>[el.dataset.columnId, el.style.width]));
  await expect.poll(cells).toEqual([["count","310px"],["title","260px"],["stage","180px"]]);
  const boardSettings=(await read()).views[1];
  const [unassigned,open,done]=boardSettings.grouping.order;
  assert.equal(unassigned,"Ungroups");
  assert(open&&done);
  const grouping={columnId:"stage",showEmpty:true,order:[done,open]};
  assert.equal(await update(table,{version:(await item()).version,grouping}),"ok");
  const toggles=database.locator(".group-toggle-btn");
  await expect(toggles).toHaveCount(3);
  await expect.poll(displayed).toEqual(["Apple","Zebra","Melon"]);
  assert.equal(await update(table,{version:(await item()).version,grouping:{columnId:"stage",direction:"desc",showEmpty:false}}),"ok");
  await expect(toggles).toHaveCount(2);
  await expect.poll(displayed).toEqual(["Zebra","Melon","Apple"]);
  await expect.poll(cells).toEqual([["count","310px"],["title","260px"],["stage","180px"]]);
  assert.equal((await item()).layout.columns[0].statistic,"sum");
  assert.equal(await update(board,{version:boardSettings.version,layout:{cardIcon:false,cardTitle:"title",columns:[{id:"count",visible:false}]}}),"ok");
  const saved=(await read()).views[1];
  assert.equal(saved.layout.cardIcon,false);
  assert.equal(saved.layout.columns.find(c=>c.id==="count").visible,false);
  assert.deepEqual(saved.grouping,boardSettings.grouping);
  assert.equal(await update(table,{version:(await item()).version,grouping:null}),"ok");
  await expect(toggles).toHaveCount(0);
  await expect.poll(displayed).toEqual(original.manual);
  const result=await read();
  assert.equal(result.views[2].id,cloned);
  assert.equal(result.views[2].name,"جدید");
  assert.deepEqual(result.views[2].sort,sort);
  assert.deepEqual(result.manual,original.manual);
  console.log("Verified saved views, native layout, grouping, empty groups, filters, sorting and manual order",{mobile,cloud,fa});
}
