import assert from "node:assert/strict";
export async function testRecordRules(page){
  const check=await page.evaluate(()=>capabilityFixture.checkRuleChanges());
  const issue=(field,code)=>({status:"invalid",issues:[{field,code}]});
  assert.deepEqual(check,{
    initial:[{field:"stage",code:"transition"}],
    missing:issue("source","reference"),distinct:issue("source","reference"),
    required:issue("size","required"),retained:true,
    back:issue("stage","transition"),changed:issue("source","condition"),
    detached:true,inverse:true,
  });
  console.log("record rules and related rows");
}
