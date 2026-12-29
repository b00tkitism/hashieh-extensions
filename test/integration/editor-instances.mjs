import assert from "node:assert/strict";

export async function testEditorInstances(page, expect, mobile, fa, touch = b=>b.tap()) {
  await page.bringToFront();
  assert(await page.evaluate(()=>capabilityFixture.instancesSupported()));
  const platform=await page.evaluate(()=>capabilityFixture.editorPlatform());
  const cloud=await page.evaluate(()=>capabilityFixture.workspace().kind==="cloud");
  const ready=ids=>expect.poll(()=>page.evaluate(ids=>capabilityFixture.containsNotes(ids),ids),{timeout:30000}).toBe(true);
  if(cloud)await ready([]);
  const {id,other,blockId}=await page.evaluate(()=>capabilityFixture.newRichParagraph());
  if(cloud)await ready([id,other]);
  const open=async (key,mode="page",beside=false)=>{
    await page.evaluate(([key,mode,beside])=>capabilityFixture.openEditor(key,mode,beside),[key,mode,beside]);
    await expect.poll(()=>page.evaluate(()=>capabilityFixture.workspace().activeDocId),{timeout:20000}).toBe(key);
  };
  const read=()=>page.evaluate(()=>capabilityFixture.readInstances());
  const events=()=>page.evaluate(()=>capabilityFixture.editorUpdates());
  const rows=async()=>(await events()).at(-1)?.editors??[];
  const row=async(key,mode="page")=>(await rows()).find(r=>r.docId===key&&r.role==="editor"&&r.mode===mode&&r.ready);
  const event=async(type,instanceId)=>(await events()).some(e=>e.changes?.some(c=>c.type===type&&c.instanceId===instanceId));
  const until=fn=>expect.poll(fn,{timeout:17000}).toBe(true);
  const active=async (key,mode="page")=>{await until(async()=>!!(await row(key,mode))?.active);return row(key,mode);};
  const watch=()=>page.evaluate(()=>capabilityFixture.startWatchingEditors());
  await open(id);
  const block=page.locator('editor-host [data-block-id="'+blockId+'"] rich-text').first();
  await expect(block).toBeVisible({timeout:24000});
  await watch();
  try{
    const first=await active(id);
    assert.equal(first.readonly,false);
    assert.equal(first.split,false);
    assert(first.instanceId&&first.paneId&&first.instanceId!==id);
    assert(await event("created",first.instanceId));
    assert(await event("ready",first.instanceId));
    assert((await read()).some(r=>r.instanceId===first.instanceId));
    if(mobile)await touch(block);else await block.click();
    await until(async()=>!!(await row(id))?.focused);
    assert(await event("focus",first.instanceId));
    await page.evaluate(()=>document.activeElement?.blur());
    await until(async()=>!(await row(id))?.focused);
    assert(await event("blur",first.instanceId));
    await open(other);
    await active(other);
    await until(()=>event("disposed",first.instanceId));
    assert(!(await read()).some(r=>r.instanceId===first.instanceId));
    await open(id);
    const second=await active(id);
    assert.notEqual(first.instanceId,second.instanceId);
    await open(id,"edgeless");
    const board=await active(id,"edgeless");
    assert.equal(board.paneId,second.paneId);
    assert(await event("mode",board.instanceId));
    await open(id);
    await active(id);
    if(platform==="desktop"){
      await open(id,"page",true);
      await until(async()=>(await rows()).filter(r=>r.docId===id&&r.ready&&r.split).length===2);
      const panes=(await rows()).filter(r=>r.docId===id&&r.split);
      assert.notEqual(panes[0].paneId,panes[1].paneId);
      assert.notEqual(panes[0].instanceId,panes[1].instanceId);
      assert.equal(panes.filter(r=>r.active).length,1);
      console.log("Verified split views of the same note");
    }
    await page.evaluate(()=>capabilityFixture.stopWatchingEditors(true));
    const frozen=await events();
    await open(other);
    await until(async()=>(await read()).some(r=>r.docId===other&&r.ready));
    assert.deepEqual(await events(),frozen);
    await watch();
    await active(other);
    console.log("Verified editor identities, access, focus, mode, disposal, cancellation and reattach",{platform,cloud,mobile,fa});
  }catch(error){
    console.log("Editor status",await read().catch(e=>e.message),JSON.stringify((await events()).slice(-3)));
    throw error;
  }finally{
    await page.evaluate(()=>capabilityFixture.stopWatchingEditors());
  }
}
