import assert from "node:assert/strict";

/** Everything the extension does goes through its public SDK. The driver
 * observes the real editor and uses the native folding control. */
export async function testOutline(page, expect, mobile) {
  assert(await page.evaluate(()=>capabilityFixture.outlineSupported()));
  const id=await page.evaluate(()=>capabilityFixture.createOutline());
  const rows=(after,limit)=>page.evaluate(({id,after,limit})=>capabilityFixture.outlinePage(id,after,limit),{id,after,limit});
  const first=await rows();
  const next=await rows(first.nextAfter);
  const items=[...first.items,...next.items];
  assert.deepEqual(items.map(item=>[item.text,item.level,item.depth]),[
    ["شروع",1,0],["List of ideas",2,1],["جزئیات",3,2],["مثال",4,3],["پایان",1,0],
  ]);
  assert.equal(items[3].parentId,items[2].id);
  assert(!next.nextAfter);
  const reveal=async ref=>{
    const result=await page.evaluate(({id,ref})=>capabilityFixture.revealHeading(id,ref)
      .then(()=>"ok",e=>[e.code,e.message]),{id,ref});
    assert.equal(result,"ok",JSON.stringify(result));
  };
  const locator=ref=>page.locator('editor-host [data-block-id="'+ref.id+'"]').first();
  const current=()=>page.evaluate(id=>capabilityFixture.currentHeading(id),id);
  const latest=()=>page.evaluate(()=>capabilityFixture.outlineChanges.at(-1));
  const following=async ref=>{
    await expect.poll(async()=> (await latest())?.heading?.id,{timeout:12000}).toBe(ref.id);
    assert.equal((await current()).id,ref.id);
    await expect(locator(ref)).toBeInViewport();
  };
  await page.evaluate(id=>capabilityFixture.watchOutline(id),id);
  await expect.poll(async()=> (await latest())?.status).toBe("inactive");
  await reveal(items[1]);
  await following(items[1]);
  await locator(items[4]).evaluate(el=>el.scrollIntoView({block:"center"}));
  await following(items[4]);
  const all=async()=> (await rows(undefined,10)).items;
  const before=await all();
  await reveal(before[1]);
  await following(before[1]);
  const toggle=locator(before[1]).locator('blocksuite-toggle-button button').first();
  await expect(toggle).toHaveAttribute("aria-expanded","true");
  if(mobile)await toggle.tap({force:true});
  else {await toggle.focus();await page.keyboard.press("Enter");}
  await expect(toggle).toHaveAttribute("aria-expanded","false");
  await expect.poll(async()=> (await all())[1].collapsed,{timeout:8000}).toBe(true);
  await expect(locator(before[2])).toBeHidden();
  const folded=await all();
  assert(folded[2].hidden);
  assert(folded[3].hidden);
  assert(!folded[4].hidden);
  const stale=await page.evaluate(({id,ref})=>capabilityFixture.revealHeading(id,ref).catch(e=>e.code),{id,ref:before[2]});
  assert.equal(stale,"stale");
  // Light DOM can mount two views of the same block IDs. Leave the folded
  // rule in the other view and ensure the active one still opens by itself.
  await locator(before[1]).evaluate((el,child)=>{
    const sheet=Array.from(el.querySelectorAll('style')).find(x=>x.textContent.includes(CSS.escape(child)));
    if(!sheet)throw new Error('Missing native heading rule');
    const peer=document.createElement('section');
    peer.id='second-outline-view';
    peer.style.cssText='position:fixed;left:-2000px;top:10px';
    const header=document.createElement('div');
    header.dataset.blockId=el.dataset.blockId;
    header.toggleAttribute('data-outline-folded',true);
    const line=document.createElement('div');
    line.dataset.blockId=child;
    line.textContent='Other view';
    peer.append(sheet.cloneNode(true),header,line);
    document.body.append(peer);
    if(getComputedStyle(line).display!=='none')throw new Error('Missing peer fold');
  },folded[2].id);
  await reveal(folded[2]);
  await following(folded[2]);
  await expect(toggle).toHaveAttribute("aria-expanded","true");
  assert.deepEqual(await all(),folded);
  await page.evaluate(()=>{
    const peer=document.getElementById('second-outline-view');
    if(getComputedStyle(peer.lastElementChild).display!=='none')throw new Error('Peer unfolded');
    peer.remove();
  });
  await reveal(folded[3]);
  await following(folded[3]);
  const listToggle=locator(folded[3]).locator("xpath=ancestor::affine-list[1]").locator("blocksuite-toggle-button button").first();
  await expect(listToggle).toHaveAttribute("aria-expanded","true");
  if(mobile)await listToggle.tap({force:true});
  else {await listToggle.focus();await page.keyboard.press("Enter");}
  await expect(listToggle).toHaveAttribute("aria-expanded","false");
  await expect(locator(folded[3])).toBeHidden();
  const foldedList=await all();
  await reveal(foldedList[3]);
  await following(foldedList[3]);
  await expect(listToggle).toHaveAttribute("aria-expanded","true");
  assert.deepEqual(await all(),foldedList);
  await page.evaluate(()=>capabilityFixture.stopOutline());
  const count=await page.evaluate(()=>capabilityFixture.outlineChanges.length);
  await reveal(foldedList[4]);
  await expect(locator(folded[4])).toBeInViewport();
  assert.equal(await page.evaluate(()=>capabilityFixture.outlineChanges.length),count);
  console.log("Outline followed a long Persian page, rejected a stale section and revealed a folded heading locally");
}
