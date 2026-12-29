import assert from "node:assert/strict";

/** The fixture under test uses the SDK. Only Playwright drives native UI. */
export async function testFind(page,expect,mobile,fa,desktop=false,touch=button=>button.tap()){
 assert(await page.evaluate(()=>capabilityFixture.findSupported()));
 if(desktop)await expect(page.locator("editor-host").first()).toBeVisible({timeout:17000});
 const id=await page.evaluate(()=>capabilityFixture.newFindPage());
 if(await page.evaluate(()=>capabilityFixture.workspace().kind==='cloud')){
   await expect.poll(()=>page.evaluate(id=>capabilityFixture.containsNotes([id]),id),{timeout:30000}).toBe(true);
 }
 await page.evaluate(id=>capabilityFixture.goToNote(id),id);
 await expect.poll(()=>page.evaluate(()=>capabilityFixture.workspace().activeDocId),{timeout:15000}).toBe(id);
 await expect(page.locator("editor-host").getByText("گزارش",{exact:true}).first()).toBeVisible({timeout:15000});
 const find=term=>page.evaluate(({id,term})=>capabilityFixture.find(id,term),{id,term});
 const move=(item,direction)=>page.evaluate(({id,item,direction})=>capabilityFixture[direction](id,item),{id,item,direction});
 const selected=async(item)=>{
   await expect.poll(()=>page.evaluate(()=>capabilityFixture.selection()?.selected),{timeout:5000}).toBe(item.expected);
   const target=await page.evaluate(()=>capabilityFixture.selection());
   assert.equal(target.offset,item.start);
   assert.equal(target.id,item.blockId);
   await expect(page.locator('editor-host [data-block-id="'+item.blockId+'"]').first()).toBeInViewport();
 };
 const bar=()=>page.evaluate(id=>capabilityFixture.openNativeFind(id,"first").then(()=>"ok",e=>e.code),id);
 if(desktop) {
   assert.equal(await bar(),"ok");
   await expect(page.locator('input').filter({visible:true}).last()).toHaveValue("first");
   await page.keyboard.press("Escape");
 }else assert.equal(await bar(),"unavailable");
 assert.equal(await find("not present here"),null);
 const code=page.locator('editor-host affine-code');
 await expect(code).toHaveCount(2);
 await code.first().evaluate(el=>el.setCollapsed(true));
 await expect(code.first().locator('.affine-code-block-container')).toHaveClass(/collapsed/);
 const visible=async item=>{
   await selected(item);
   await expect.poll(()=>page.evaluate(expected=>{
     const native=document.getSelection();
     if(!native?.rangeCount||native.toString()!==expected)return ['missing selection',native?.rangeCount,native?.toString()?.slice(0,40),native?.anchorNode?.parentElement?.tagName,document.activeElement?.tagName,document.activeElement?.className?.slice?.(0,40),document.querySelector('editor-host')?.event?.active,document.querySelector('affine-code .affine-code-block-container')?.className];
     const range=native.getRangeAt(0);
     const rect=range.getBoundingClientRect();
     const page=range.startContainer.parentElement.closest('.affine-page-viewport')?.getBoundingClientRect();
     const point=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
     if(rect.width>0 && rect.top>=Math.max(0,page?.top||0) && rect.bottom<=Math.min(window.innerHeight,page?.bottom||window.innerHeight) && point?.closest('affine-code rich-text'))return 'visible';
     const scroll=[];
     for(let el=range.startContainer.parentElement;el;el=el.parentElement){
       if(el.scrollHeight>el.clientHeight+1||el.matches('.affine-page-viewport')){
          scroll.push([el.tagName,el.className?.slice?.(0,32),el.getBoundingClientRect().top,el.clientHeight,el.scrollTop,el.scrollHeight,getComputedStyle(el).overflowY]);
       }
     }
     return [rect.top,rect.bottom,rect.width,point?.tagName,scroll];
   },item.expected),{timeout:5000}).toEqual('visible');
 };
 await visible(await find("needle88"));
 assert.equal(await code.first().evaluate(el=>el.model.props.collapsed),true);
 if(mobile && !desktop){
   const toolbar=page.locator('affine-keyboard-toolbar').first();
   if(await toolbar.isVisible()) {
     const gap=()=>toolbar.evaluate(el=>el.getBoundingClientRect().top-document.getSelection().getRangeAt(0).getBoundingClientRect().bottom);
     const y=await gap();
     await page.evaluate(d=>window.scrollBy({top:-d-5,behavior:"instant"}),y);
     await page.keyboard.press('Shift+ArrowLeft');
     await expect.poll(gap).toBeGreaterThanOrEqual(7);
   }
 }
 await code.last().evaluate(el=>el.setPreviewState(true));
 await expect(code.last().locator('rich-text')).toBeHidden();
 await visible(await find("preview99"));
 assert.equal(await code.last().evaluate(el=>el.model.props.preview),true);
 console.log("Found visible source in long folded code and preview without changing saved folds");
 const first=await find("مثال");
 assert.equal(first.total,3);
 assert.equal(first.start,3);
 await selected(first);
 const second=await move(first,"nextMatch");
 assert.equal(second.index,1);
 await selected(second);
 const last=await move(first,"previousMatch");
 assert.equal(last.index,2);
 await selected(last);
 await page.evaluate(({id,first})=>capabilityFixture.highlight(id,first),{id,first});
 await selected(first);
 const review=async(item,text)=>{
    await page.evaluate(({id,item,text})=>{
      window.replaceDone=undefined;
      window.replaceResult=capabilityFixture.requestReplace(id,item,text)
        .catch(e=>e.code??e.message).then(value=>window.replaceDone=value);
    },{id,item,text});
    await page.waitForFunction(()=>window.replaceDone||document.querySelector('[role=alertdialog]'));
    assert.equal(await page.evaluate(()=>window.replaceDone),undefined);
    const dialog=page.getByRole("alertdialog",{name:fa?"این مورد جایگزین شود؟":"Replace this match?"});
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("آزمایش یافتن");
    await expect(dialog.locator('.ext-decision-mention')).toHaveText(item.expected);
    await expect(dialog).toContainText(text);
    return dialog;
 };
 const confirm=async dialog=>{
   const approve=dialog.getByRole("button",{name:fa?"جایگزینی متن":"Replace text",exact:true});
   await approve.scrollIntoViewIfNeeded();
   if(mobile)await touch(approve);
   else await approve.press("Enter");
   return page.evaluate(()=>window.replaceResult);
 };
 const content=()=>page.evaluate(id=>capabilityFixture.readHistoryNote(id),id);
 const before=await content();
 const cancellation=await review(first,"نمونه");
 if(mobile)await touch(cancellation.locator(".ext-close"));
 else await page.keyboard.press("Escape");
 assert.equal(await page.evaluate(()=>window.replaceResult),"cancelled");
 assert.deepEqual(await content(),before);
 assert.equal(await confirm(await review(second,"نمونه")),"saved");
 assert((await content()).some(x=>x.text==="💡 مثال first نمونه"));
 assert.equal(await page.evaluate(({id,first})=>capabilityFixture.requestReplace(id,first,"Again").catch(e=>e.code),{id,first}),"stale");
 const spaces=await find(" ");
 const whitespace=await review(spaces,"    ");
 const after=whitespace.locator(".ext-decision dd > bdi").filter({hasText:/^"    "$/});
 assert.equal(await after.textContent(),'"    "');
 assert.equal(await after.evaluate(el=>getComputedStyle(el).whiteSpace),"pre-wrap");
 if(mobile)await touch(whitespace.locator(".ext-close"));else await page.keyboard.press("Escape");
 assert.equal(await page.evaluate(()=>window.replaceResult),"cancelled");
 const next=await find("مثال");
 assert.equal(next.total,2);
 const stale=await review(next,"دوم");
 await page.evaluate(id=>capabilityFixture.editHistoryNote(id,"آزمایش یافتن","گزارش تازه"),id);
 assert.equal(await confirm(stale),"stale");
 assert((await content()).some(x=>x.text==="💡 مثال first نمونه"));
 console.log("Find selected Persian text in reading order, kept the cancellation unchanged, saved one replacement and refused stale approval");
}
