import assert from "node:assert/strict";

/** Page content is made via the public SDK. This driver checks the native
 * rendering separately, both live and after leaving and reopening the note. */
export async function testNativeBlocks(page,expect) {
  assert(await page.evaluate(()=>capabilityFixture.blocksSupported()));
  if(process.argv.includes("--blocks") && !process.argv.includes("--android")){
    await expect(page.locator("editor-host").first()).toBeVisible({timeout:18000});
  }
  const cloud=await page.evaluate(()=>capabilityFixture.workspace().kind==="cloud");
  if(cloud)await expect.poll(()=>page.evaluate(async()=>(await capabilityFixture.catalog({waitMs:8000})).status),{timeout:30000}).toBe("ready");
  const saved=await page.evaluate(()=>capabilityFixture.newBlocksPage());
  const {id,box,math}=saved;
  const open=async target=>{
    if(cloud)await expect.poll(()=>page.evaluate(id=>capabilityFixture.containsNotes([id]),target),{timeout:30000}).toBe(true);
    await page.evaluate(id=>capabilityFixture.goToNote(id),target);
    await expect.poll(()=>page.evaluate(()=>capabilityFixture.workspace().activeDocId),{timeout:15000}).toBe(target);
  };
  await open(id);
  const native=id=>page.locator('editor-host [data-block-id="'+id+'"]').first();
  const callout=native(box.id);
  const equation=native(math.id);
  const icon=callout.getByTestId("callout-emoji");
  await expect(icon).toContainText("💡",{timeout:15000});
  await expect(callout.getByText("یادداشت مهم",{exact:true})).toBeVisible();
  await expect(callout.getByText("Second child",{exact:true})).toBeVisible();
  await expect(equation.locator(".katex-html")).toBeVisible();
  const staleEditor = !process.argv.includes("--mobile") && !process.argv.includes("--android");
  const menu=page.locator("latex-editor-menu");
  if(staleEditor){
    const value=equation.locator(".latex-block-container");
    await value.click();
    if(!await menu.isVisible())await value.click();
    await expect(menu).toBeVisible();
  }
  const change=()=>page.evaluate(v=>capabilityFixture.updateNativeBlocks(v),saved);
  assert.equal(await change(),"saved");
  if(staleEditor)await expect(menu).toHaveCount(0);
  const check=async()=>{
    await expect(icon).toContainText("🌳",{timeout:15000});
    await expect(callout.getByText("ویرایش شد",{exact:true})).toBeVisible();
    await expect(callout.getByText("Second child",{exact:true})).toBeVisible();
    await expect(equation.locator(".katex-html .mfrac")).toBeVisible();
  };
  await check();
  if(staleEditor){
    const value=equation.locator(".latex-block-container");
    await value.click();
    if(!await menu.isVisible())await value.click();
    await expect(menu.locator("rich-text")).toBeVisible();
    await menu.locator("rich-text").click();
    await page.keyboard.press("Control+a");
    await page.keyboard.type("y+2");
    await expect(menu).toContainText("y+2");
    await page.keyboard.press("Control+a");
    await page.keyboard.type("\\frac{3}{4}");
    await expect(menu).toContainText("\\frac{3}{4}");
    await page.keyboard.press("Enter");
    await expect(menu).toHaveCount(0);
    await check();
  }
  assert.equal(await change(),"stale");
  await open(await page.evaluate(()=>capabilityFixture.create("Another note")));
  await expect(callout).toHaveCount(0,{timeout:10000});
  await open(id);
  await check();
  console.log("Native callout and equation rendered, updated, rejected an old edit and reopened with unrelated text intact");
}
