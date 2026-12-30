import assert from "node:assert/strict";
export async function testStructuredRecords(page,expect,mobile,fa,touch=button=>button.tap()){
  assert(await page.evaluate(()=>capabilityFixture.structuredSupported()));
  const cloud=await page.evaluate(()=>capabilityFixture.workspace().kind==="cloud");
  if(cloud)await expect.poll(()=>page.evaluate(()=>capabilityFixture.containsNotes([])),{timeout:30000}).toBe(true);
  if(cloud){
    const current=()=>page.evaluate(()=>capabilityFixture.recordPolicyVersion());
    const before=await current();
    const authorize=async accept=>{
      await page.evaluate(previous=>{
        window.recordPolicyResult=capabilityFixture.approveRecordAccess(previous).catch(e=>e.code);
      },before);
      const review=page.getByRole("alertdialog",{ name:fa?"دسترسی به رکوردهای مشترک تغییر کند؟":"Change shared record access?", exact:true });
      await expect(review).toBeVisible({timeout:15000});
      for(const value of ["sample","owners","guests","reviewed","east","west","reading","minimum","transition","approval","sha256:"])
        await expect(review).toContainText(value);
      const button=accept?review.getByRole("button",{name:fa?"اعمال دسترسی به رکوردها":"Apply record access",exact:true}):review.locator(".ext-footer .ext-button").first();
      await button.scrollIntoViewIfNeeded();
      if(mobile)await touch(button);
      else if(accept)await button.press("Enter");
      else await page.keyboard.press("Escape");
      await expect(review).toHaveCount(0);
      return page.evaluate(()=>window.recordPolicyResult);
    };
    assert.equal(await authorize(false),"cancelled");
    assert.equal(await current(),before);
    const approved=await authorize(true);
    assert.match(approved,/^[a-f0-9-]{36}$/);
    assert.notEqual(approved,before);
    assert.equal(await current(),approved);
    assert.equal(await page.evaluate(previous=>capabilityFixture.approveRecordAccess(previous).catch(e=>e.code),before),"stale");
  } else {
    assert.equal(await page.evaluate(()=>capabilityFixture.recordPolicyVersion().catch(e=>e.code)),"unavailable");
  }
  const state=await page.evaluate(()=>capabilityFixture.runStructuredRecords());
  assert.deepEqual(state.schema,{status:"ready",scope:cloud?"server":"local",sequence:cloud});
  assert.deepEqual(state.issues.map(x=>x.field+":"+x.code).sort(),["amount:type","color:choice","title:required"]);
  assert.deepEqual(state.invalid,{status:"invalid",issues:[{field:"color",code:"choice"}]});
  assert.deepEqual(state.duplicate,{status:"invalid",issues:[{field:"code",code:"duplicate"}]});
  assert.equal(state.stale,"stale");
  assert(state.updated&&state.retained&&state.cleared);
  assert.equal(state.color,"blue");
  if(cloud){
    assert(Number.isSafeInteger(state.first)&&state.first>0);
    assert.equal(state.second,state.first+1);
  }else assert(state.first===undefined&&state.second===undefined);
  const scoped=await page.evaluate(()=>capabilityFixture.exerciseScopes());
  assert.deepEqual(scoped,cloud?{status:"ok",denied:"permission_denied",temperature:12,counters:true,moved:true,promoted:true,
    policyChecks:[[["value","condition"]],[["state","transition"]],[["correction","approval"]],"ok","ok"]}:{status:"unavailable"});
  console.log("structured records",mobile?"mobile":"desktop",fa?"fa":"en",cloud?"cloud":"local");
}
