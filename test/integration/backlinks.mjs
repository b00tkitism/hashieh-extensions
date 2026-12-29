import assert from "node:assert/strict";

/** An external consumer uses the ABI. Only the test driver sees the UI. */
export async function testBacklinks(page,expect,mobile,fa){
 assert(await page.evaluate(()=>capabilityFixture.backlinksSupported()));
 const {one,two,target}=await page.evaluate(()=>capabilityFixture.newBacklinks());
 const rows=(after,limit)=>page.evaluate(({target,after,limit})=>capabilityFixture.backlinks(target,after,limit),{target,after,limit});
 const all=async()=> (await rows(undefined,10)).items;
 await expect.poll(async()=> (await all().catch(e=>{if(/Access denied/.test(e.message))return [];throw e})).length,{timeout:30000}).toBe(3);
 const first=await rows();
 assert.equal(first.items.length,2);
 assert(first.nextAfter);
 const second=await rows(first.nextAfter);
 assert(!second.nextAfter);
 const items=[...first.items,...second.items];
 assert.deepEqual(items.map(item=>item.docId).sort(),[one,one,two].sort());
 assert(items.every(item=>item.kind==="card"));
 const locator=ref=>page.locator('editor-host [data-block-id="'+ref+'"]').first();
 const onSource=async id=>await expect.poll(()=>page.evaluate(()=>capabilityFixture.workspace().activeDocId),{timeout:10000}).toBe(id);
 const go=async id=>{
   await page.evaluate(id=>capabilityFixture.goToNote(id),id);
   await onSource(id);
 };
 await go(one);
 const heading=await page.evaluate(async id=>(await capabilityFixture.outlinePage(id)).items[0],one);
 const toggle=locator(heading.id).locator("blocksuite-toggle-button button").first();
 await expect(toggle).toHaveAttribute("aria-expanded","true");
 if(mobile)await toggle.tap({force:true});
 else await toggle.press("Enter");
 await expect(toggle).toHaveAttribute("aria-expanded","false");
 const folded=items.find(item=>item.docId===one);
 await expect(locator(folded.blockId)).toBeHidden();
 await go(target);
 const show=async()=>{
    await page.evaluate(id=>{
      window.backlinkDone=undefined;
      window.backlinkResult=capabilityFixture.showBacklinks(id)
        .catch(e=>e.code??e.message).then(value=>window.backlinkDone=value);
    },target);
    await page.waitForFunction(()=>window.backlinkDone||document.querySelector("dialog[open]"));
    assert.equal(await page.evaluate(()=>window.backlinkDone),undefined);
    const dialog=page.getByRole("dialog",{name:fa?"پیوندهای بازگشتی":"Backlinks"});
    await expect(dialog).toBeVisible();
    const group=dialog.getByRole("button",{name:"یادداشت نخست"});
    await expect(group).toBeVisible();
    if(mobile)await group.tap();
    else await group.press("Enter");
    await expect(group).toHaveAttribute("aria-expanded","true");
    const choices=dialog.getByRole("button",{name:fa?"کارت یادداشت":"Note card"});
    await expect(choices).toHaveCount(2);
    return {choices,dialog};
 };
 const {dialog}=await show();
 if(mobile)await dialog.locator(".ext-close").tap();
 else await page.keyboard.press("Escape");
 assert.equal(await page.evaluate(()=>window.backlinkResult),"cancelled");
 const {choices}=await show();
 assert.equal(await page.evaluate(id=>capabilityFixture.showBacklinks(id).catch(e=>e.code),target),"busy");
 if(mobile)await choices.first().tap();
 else await choices.first().press("Space");
 assert.equal(await page.evaluate(()=>window.backlinkResult),"opened");
 await onSource(one);
 await expect(locator(folded.blockId)).toBeInViewport();
 assert((await page.evaluate(async id=>(await capabilityFixture.outlinePage(id)).items[0],one)).collapsed);
 const other=items.find(item=>item.docId===two);
 await page.evaluate(({target,other})=>capabilityFixture.followBacklink(target,other),{target,other});
 await onSource(two);
 const removed=items.find(item=>item.docId===one);
 await page.evaluate(ref=>capabilityFixture.removeCard(ref),removed);
 assert.equal(await page.evaluate(({target,removed})=>capabilityFixture.followBacklink(target,removed).catch(e=>e.code),{target,removed}),"stale");
 await page.evaluate(id=>capabilityFixture.trashSource(id),one);
 await expect.poll(async()=> (await all()).map(x=>x.docId)).toEqual([two]);
 console.log("Backlink previews grouped and opened live cards, rejected a removed reference and excluded Trash");
 if(!mobile){
   const {id,databaseId}=await page.evaluate(()=>capabilityFixture.openDatabaseSource());
   await onSource(id);
   for(const [index,kind] of [[1,"cell"],[0,"row"]]){
     const cell=page.locator('editor-host dv-table-view-cell-container').nth(index);
     await expect(cell).toBeVisible({timeout:10000});
     await cell.click({delay:100});
     await cell.click({delay:100});
     await cell.click();
     await page.keyboard.press("End");
     await page.keyboard.type(" @");
     const menu=page.locator(".linked-doc-popover");
     await expect(menu).toBeVisible();
     await page.keyboard.type("Lookup",{delay:70});
     await menu.getByText("مقصد پیوند").first().click({timeout:5000});
     await expect(cell.locator(".affine-reference-title").first()).toContainText("مقصد پیوند");
     await page.keyboard.press("Escape");
     const match=async()=> (await all()).find(x=>x.kind===kind);
     await expect.poll(match,{timeout:15000}).toBeTruthy();
     const found=await match();
     assert.equal(found.databaseId,databaseId);
     assert.equal(found.preview,"برنامه");
   }
   await page.evaluate(({target,other})=>capabilityFixture.followBacklink(target,other),{target,other});
   await onSource(two);
   const item=(await all()).find(x=>x.kind==="row");
   await page.evaluate(({target,item})=>capabilityFixture.followBacklink(target,item),{target,item});
   await onSource(id);
   await expect(page.locator('editor-host [data-block-id="'+databaseId+'"]').first()).toBeInViewport();
   console.log("Native @ references in a row and a rich text cell navigate to the correct database");
 }
 const canvas=await page.evaluate(id=>capabilityFixture.canvasSource(id),target);
 const canvasLink=async()=> (await all()).find(x=>x.blockId===canvas.card);
 await expect.poll(canvasLink,{timeout:16000}).toBeTruthy();
 const result=await canvasLink();
 assert.equal(result.mode,"edgeless");
 const openCanvas=()=>page.evaluate(({target,result})=>capabilityFixture.followBacklink(target,result),{target,result});
 const centered=async()=> {
   const [x,y]=(await page.evaluate(()=>capabilityFixture.canvasCenter()))??[];
   return Math.abs(x-2760)<400&&Math.abs(y-1900)<500;
 };
 await openCanvas();await onSource(canvas.id);
 await expect.poll(centered).toBeTruthy();
 await page.evaluate(()=>capabilityFixture.panAway());
 await expect.poll(centered).toBeFalsy();
 await openCanvas();
 await expect.poll(centered).toBeTruthy();
 console.log("Backlinks center the canvas on the referencing note, including after panning away");
 await page.evaluate(id=>{
   window.backlinkResult=capabilityFixture.showBacklinks(id).catch(e=>e.code??e.message);
 },target);
 const dialogEnd=page.getByRole("dialog",{name:fa?"پیوندهای بازگشتی":"Backlinks"});
 await expect(dialogEnd.getByRole("button",{name:"Another source"})).toBeVisible();
 await page.evaluate(id=>capabilityFixture.trashSource(id),two);
 await expect(dialogEnd).toBeHidden();
 assert.equal(await page.evaluate(()=>window.backlinkResult),"permission_denied");
 // Restore page mode for the next test's cross-window editor checks.
 await go(target);
 await expect(page.locator("editor-host affine-paragraph").first()).toBeVisible();
}
