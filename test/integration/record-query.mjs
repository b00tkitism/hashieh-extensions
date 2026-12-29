import assert from "node:assert/strict";
export async function testRecordQuery(page){
  const cloud=await page.evaluate(()=>capabilityFixture.workspace().kind==="cloud");
  const check=await page.evaluate(()=>capabilityFixture.checkRecordQuery());
  assert.equal(check.stable,true);
  assert.equal(check.stale,"stale");
  assert.equal(check.invalid,"invalid");
  assert.deepEqual(check.result,cloud?{
    total:4,last:true,amounts:[7,5,0,null],
    measures:{present:3,missing:1,sum:12,average:4},
    groups:[
      {key:"blue",count:2,measures:{present:2,missing:0,sum:12,average:6}},
      {key:"green",count:2,measures:{present:1,missing:1,sum:0,average:0}},
    ]
  }:"unavailable");
  console.log("record query",cloud?"shared":"local");
}
