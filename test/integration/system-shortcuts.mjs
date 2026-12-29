import assert from "node:assert/strict";

export async function testSystemShortcuts(page, expect, _mobile, fa) {
  const calls = () => page.evaluate(() => capabilityFixture.systemCalls());
  const current = () => page.evaluate(() => capabilityFixture.systemCurrent());
  const key = name => "$mod+Shift+" + name;
  await page.evaluate(() => capabilityFixture.systemCommand());
  const workspace = await page.evaluate(() => capabilityFixture.workspace());
  if (workspace.kind==="cloud") await expect.poll(()=>page.evaluate(()=>capabilityFixture.containsNotes([])),{timeout:30000}).toBe(true);
  const bind = async (name, accept, previous) => {
    await page.evaluate(value => {
      window.systemDone = false;
      window.systemResult = capabilityFixture.systemBind(value)
        .catch(e => e.code ?? e.name)
        .finally(() => {window.systemDone=true;});
    }, key(name));
    await page.waitForFunction(() => window.systemDone || document.querySelector('[role=alertdialog]'));
    const result = () => page.evaluate(()=>window.systemResult);
    if (!page.systemKey) {
      assert.equal(await result(),"unavailable");
      return;
    }
    if(await page.evaluate(()=>window.systemDone)) assert.fail("Expected system shortcut approval, got " + await result());
    const modal = page.getByRole("alertdialog",{ name: fa ? "میان‌بر سراسری مجاز باشد؟" : "Allow a system-wide shortcut?" });
    await expect(modal).toBeVisible();
    for(const text of [workspace.id, "Test shortcut · میان‌بر", "capability-consumer.system-test", "Ctrl+Shift+"+name])
      await expect(modal).toContainText(text);
    if(previous)await expect(modal).toContainText("Ctrl+Shift+"+previous);
    if(accept) await modal.getByRole("button",{name:fa?"اجازه به میان‌بر":"Allow shortcut",exact:true}).press("Enter");
    else await page.keyboard.press("Escape");
    const value = await result();
    await expect(modal).toHaveCount(0);
    return value;
  };
  try {
    assert(await page.evaluate(()=>capabilityFixture.systemSupported()));
    if(!page.systemKey){
      await bind("F8",false);
      return;
    }
    const os=page.systemKey;
    const free=async name=>expect.poll(()=>os("bound",name)).toBe(false);
    assert.equal(await bind("F8",false),"cancelled");
    assert.equal(await current(),null);
    await free("F8");
    assert.equal(await bind("F8",true),"registered");
    assert.equal(await current(),key("F8"));
    assert.equal(await os("bound","F8"),true);
    await os("press","F8");
    await expect.poll(calls,{timeout:12000}).toBe(1);
    assert(await os("reserve","F9"));
    try {
      assert.equal(await bind("F9",true,"F8"),"conflict");
      assert.equal(await current(),key("F8"));
      assert(await os("bound","F8"));
    } finally { await os("remove","F9"); }
    assert.equal(await bind("F7",false,"F8"),"cancelled");
    assert.equal(await current(),key("F8"));
    assert.equal(await bind("F7",true,"F8"),"registered");
    await free("F8");
    assert.equal(await current(),key("F7"));
    await os("press","F7");
    await expect.poll(calls,{timeout:12000}).toBe(2);
    await page.evaluate(()=>capabilityFixture.systemRelease());
    await free("F7");
    assert.equal(await current(),null);
    assert.equal(await bind("F9",true),"registered");
    await page.evaluate(()=>capabilityFixture.systemAbort());
    await free("F9");
    assert.equal(await current(),null);
  } finally { await page.evaluate(()=>capabilityFixture.systemDispose()); }
}
