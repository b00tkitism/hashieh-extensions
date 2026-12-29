import assert from "node:assert/strict";

/** Separate application checks. The public consumer receives only SDK values. */
export async function testInline(page,expect,mobile,fa,touch=b=>b.tap()){
  assert(await page.evaluate(()=>capabilityFixture.inlineSupported()));
  if(process.argv.includes("--inline")&&!mobile)await expect(page.locator("editor-host").first()).toBeVisible({timeout:18000});
  const cloud=await page.evaluate(()=>capabilityFixture.workspace().kind==="cloud");
  const ready=ids=>expect.poll(()=>page.evaluate(ids=>capabilityFixture.containsNotes(ids),ids),{timeout:30000}).toBe(true);
  if(cloud)await ready([]);
  const {id,target,other,blockId,targetBlock}=await page.evaluate(()=>capabilityFixture.newInlinePage());
  if(cloud)await ready([id,target,other]);
  const open=async key=>{
    await page.evaluate(id=>capabilityFixture.goToNote(id),key);
    await expect.poll(()=>page.evaluate(()=>capabilityFixture.workspace().activeDocId),{timeout:16000}).toBe(key);
  };
  await open(id);
  const paragraph=page.locator('editor-host [data-block-id="'+blockId+'"]').first();
  await expect(paragraph).toContainText("پایان",{timeout:19000});
  const read=()=>page.evaluate(({id,blockId})=>capabilityFixture.inlineState(id,blockId),{id,blockId});
  const result=()=>page.evaluate(()=>window.inlineResult);
  const request=async (offset,object,update=false,version)=>{
    await page.evaluate(({id,blockId,offset,object,update,version})=>{
      const method=update?'updateInline':'insertInline';
      window.inlineDone=false;
      window.inlineResult=capabilityFixture[method](id,{blockId,version,offset,object})
        .catch(e=>({code:e.code??"error"}))
        .finally(()=>window.inlineDone=true);
    },{id,blockId,offset,object,update,version:version??(await read()).version});
  };
  const submit=async(offset,object,expected=[],update=false,accept=true)=>{
    await request(offset,object,update);
    await page.waitForFunction(()=>window.inlineDone||document.querySelector('[role="alertdialog"]'),null,{timeout:17000});
    if(await page.evaluate(()=>window.inlineDone))assert.fail("Review unavailable "+JSON.stringify(await result()));
    const dialog=page.getByRole("alertdialog",{name:update?(fa?"این مورد در متن تغییر کند؟":"Change this item in the text?"):(fa?"در متن درج شود؟":"Insert in text?")});
    await expect(dialog).toBeVisible();
    for(const text of ["آزمایش در متن",blockId,...expected])await expect(dialog).toContainText(text);
    await expect(dialog.locator(".ext-button")).toBeFocused();
    const button=accept?dialog.getByRole("button",{name:fa?"اعمال تغییر":"Apply change",exact:true}):dialog.locator(".ext-close");
    await button.scrollIntoViewIfNeeded();
    if(mobile)await touch(button);
    else if(accept)await button.press("Enter");
    else await page.keyboard.press("Escape");
    const outcome=await result();
    if(update&&outcome.code==="stale"&&expected.includes("x^2")&&checkDraft){
      // A click can commit the focused native editor before the cloud
      // recheck. Require that exact draft and a new review for the new value.
      assert.deepEqual((await read()).objects,[{offset:6,object:formula("d+5")}]);
      console.log("The editor saved the draft first. Old approval was refused");
      return submit(offset,object,["d+5",object.latex],true);
    }
    assert.deepEqual(outcome,accept?{status:update?"updated":"inserted",blockId,offset}:{status:"cancelled"});
  };
  const checkDraft=!mobile;
  const initial=await read();
  const formula=latex=>({kind:"formula",latex});
  const foot=(label,docId)=>({kind:"footnote",label,reference:{type:"doc",docId}});
  const ref=(pageId,title)=>({kind:"reference",pageId,...(title?{title}:{})});
  const math=paragraph.locator("affine-latex-node");
  const reference=paragraph.locator("affine-reference");
  const footnote=paragraph.locator("affine-footnote-node");
  await submit(6,formula("x^2"),["First","پایان","x^2"],false,false);
  assert.deepEqual(await read(),initial);
  await submit(6,formula("x^2"),["x^2"]);
  await expect(math.locator(".katex-html")).toBeVisible();
  const dialog=page.locator("latex-editor-menu");
  if(checkDraft){
    await math.locator(".latex-container").click();
    await expect(dialog.locator("rich-text")).toBeVisible();
    await dialog.locator("rich-text").click();
    await page.keyboard.press("Control+a");
    await page.keyboard.type("d+5");
    await expect(dialog).toContainText("d+5");
  }
  await submit(6,formula("\\frac{1}{2}"),["x^2","\\frac{1}{2}"],true);
  if(checkDraft)await expect(dialog).toHaveCount(0);
  await expect(math.locator(".mfrac")).toBeVisible();
  if(checkDraft){
    await math.locator(".latex-container").click();
    await expect(dialog.locator("rich-text")).toBeVisible();
    await dialog.locator("rich-text").click();
    await page.keyboard.press("Control+a");
    await page.keyboard.type("y+2");
    await expect(dialog).toContainText("y+2");
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    await expect.poll(async()=>(await read()).objects).toEqual([{offset:6,object:formula("y+2")}]);
    await submit(6,formula("\\frac{1}{2}"),["y+2","\\frac{1}{2}"],true);
    await expect(math.locator(".mfrac")).toBeVisible();
  }
  await request(6,formula("old"),true,initial.version);
  assert.deepEqual(await result(),{code:"stale"});
  await submit(0,ref(other),["Research source",other]);
  await expect(reference).toContainText("Research source",{timeout:13000});
  const link={...ref(target,"بخش یک"),blockId:targetBlock,mode:"page"};
  await submit(0,link,["Research source","سند نمونه","بخش یک",targetBlock],true);
  await expect(reference).toContainText("بخش یک");
  const end=(await read()).text.length;
  await submit(end,foot("۱",target),["سند نمونه"]);
  await expect(footnote).toContainText("۱");
  await submit(end,foot("۲",other),["سند نمونه","Research source"],true);
  await expect(footnote).toContainText("۲");
  const final=await read();
  assert.equal(final.text," First  🌱 سپس پایان ");
  assert.deepEqual(final.objects,[{offset:0,object:link},{offset:7,object:formula("\\frac{1}{2}")},{offset:end,object:foot("۲",other)}]);
  await open(other);
  await expect(page.locator("editor-host").getByText("Second paragraph",{exact:true}).first()).toBeVisible({timeout:13000});
  await open(id);
  await expect(math.locator(".mfrac")).toBeVisible({timeout:14000});
  await expect(reference).toContainText("بخش یک");
  await expect(footnote).toContainText("۲");
  assert.deepEqual((await read()).objects,final.objects);
  console.log("Formula, note and block links, and footnote stayed native through insertion, update, cancellation and reopening");
}
