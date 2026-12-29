import assert from "node:assert/strict";
export async function testRecordHistory(page,expect){
 const state=()=>page.evaluate(()=>capabilityFixture.recordStreamState());
 const start=await page.evaluate(()=>capabilityFixture.beginRecordWatch());
 const waiting={timeout:25000};
 try{
  await expect.poll(async()=>(await state()).queries,waiting).toBe(1);
  if(start.local){
    assert.equal(start.history,"unavailable");
    return;
  }
  assert.equal(start.muted,true);
  assert.equal((await state()).count,0);
  const event=await page.evaluate(()=>capabilityFixture.changeWatchedRecord());
  assert.deepEqual(event,{stale:"stale",gap:"gap",from:"اول",to:"دوم",actor:true,at:true,ids:true});
  await expect.poll(async()=>(await state()).average,waiting).toBe(7);
  const changed=await state();
  assert.deepEqual(changed.changed,[start.id]);
  assert.deepEqual(changed.events,[]);
  await page.evaluate(()=>capabilityFixture.continueRecordWatch());
  await expect.poll(async()=>(await state()).current,waiting).toBe(true);
  assert.deepEqual((await state()).events,["create","update"]);
  assert.deepEqual(await page.evaluate(()=>capabilityFixture.resumeRecordWatch()),{stopped:"disposed",status:"ok"});
  await expect.poll(async()=>(await state()).count,waiting).toBe(0);
  await expect.poll(async()=>(await state()).events,waiting).toEqual(["create","update","update"]);
  assert.deepEqual((await state()).removed,[start.id]);
  console.log("history, snapshots, muted replay, resume and query refresh");
 } finally{
  const result=await page.evaluate(()=>capabilityFixture.stopRecordWatch());
  assert.equal(result.view,"disposed");
  if(!start.local)assert.equal(result.events,"disposed");
 }
}
