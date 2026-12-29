import assert from "node:assert/strict";

export async function testTypedProperties(page,expect,mobile,fa){
  const cloud=await page.evaluate(()=>capabilityFixture.workspace().kind==="cloud");
  const ready=async ids=>{
    if(cloud) await expect.poll(()=>page.evaluate(ids=>capabilityFixture.containsNotes(ids),ids),{timeout:30000}).toBe(true);
  };
  await ready([]);
  const id=await page.evaluate(()=>capabilityFixture.typedExample());
  await ready([id]);
  const check=await page.evaluate(id=>capabilityFixture.typedExampleCheck(id),id);
  assert.deepEqual(check,{
    values:{phase:{optionId:"draft"},groups:{optionIds:["draft","done"]},period:{start:"2024-02-29",end:"2024-03-01"},elapsed:{milliseconds:0},address:{url:"https://example.invalid/یادداشت?a=1,2"}},
    person:cloud,matched:true,unchanged:true,phase:"پیش‌نویس"
  });
  const phase=()=>page.evaluate(id=>capabilityFixture.typedExamplePhase(id),id);
  assert.equal(await phase(),"draft");
  await page.evaluate(id=>capabilityFixture.goToNote(id),id);
  await expect(page.locator("editor-host").first()).toBeVisible({timeout:24000});
  if(!mobile){
    const select=page.getByRole("combobox",{name:"QA مرحله",exact:true});
    const toggle=page.getByTestId("page-info-collapse").first();
    if(!await select.isVisible())await toggle.click({timeout:18000});
    await expect(select).toHaveValue("draft");
    await expect(select.locator('option[value="draft"]')).toHaveText("پیش‌نویس");
    await select.selectOption("done");
    await expect.poll(phase,{timeout:18000}).toBe("done");
    await expect(page.getByLabel("QA elapsed",{exact:true})).toHaveValue("0");
    await expect(page.getByLabel("QA URL",{exact:true})).toHaveValue("https://example.invalid/یادداشت?a=1,2");
  }
  console.log("typed properties",mobile?"mobile":"desktop",fa?"fa":"en",cloud?"cloud":"local");
}
