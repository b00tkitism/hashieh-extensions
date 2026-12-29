import assert from "node:assert/strict";

/** Separate application checks. Only the test driver inspects the renderer. */
export async function testRichText(page,expect,mobile,fa,touch = b=>b.tap()) {
  assert(await page.evaluate(()=>capabilityFixture.richSupported()));
  const cloud=await page.evaluate(()=>capabilityFixture.workspace().kind==="cloud");
  const ready=ids=>expect.poll(()=>page.evaluate(ids=>capabilityFixture.containsNotes(ids),ids),{timeout:30000}).toBe(true);
  if(cloud)await ready([]);
  const {id,other,blockId,list}=await page.evaluate(()=>capabilityFixture.newRichParagraph());
  if(cloud)await ready([id,other]);
  const open=async key=>{
    await page.evaluate(id=>capabilityFixture.goToNote(id),key);
    await expect.poll(()=>page.evaluate(()=>capabilityFixture.workspace().activeDocId),{timeout:18000}).toBe(key);
  };
  await open(id);
  const block=key=>page.locator('editor-host [data-block-id="'+key+'"]').first();
  const paragraph=block(blockId);
  const item=block(list);
  const original="First 🌱 سپس پایان";
  await expect(paragraph).toContainText(original,{timeout:24000});
  const read=(key=blockId)=>page.evaluate(([id,key])=>capabilityFixture.inlineState(id,key),[id,key]);
  const write=(state,offset,length,style)=>page.evaluate(([id,input])=>capabilityFixture.formatInline(id,input).catch(e=>({code:e.code??"error"})),[id,{blockId:state.blockId,version:state.version,offset,length,style}]);
  const before=await read();
  assert.equal(before.text,original);
  assert.deepEqual(before.runs,[{offset:0,length:5,style:{bold:true}},{offset:5,length:original.length-5,style:{}}]);
  const highlight={color:"blue",background:"yellow",underline:true};
  const styled={...highlight,bold:true};
  const first=paragraph.locator("affine-text > span").filter({hasText:"First"}).first();
  const originalColor=await first.evaluate(node=>getComputedStyle(node).color);
  assert.deepEqual(await write(before,7,1,highlight),{code:"invalid"});
  assert.deepEqual(await write(before,0,5,highlight),{status:"formatted",blockId,offset:0,length:5});
  assert.deepEqual(await write(before,0,5,{color:"grey"}),{code:"stale"});
  const appearance=async span=>span.evaluate(x=>{
    const css=getComputedStyle(x);
    return {foreground:css.color,background:css.backgroundColor,
      weight:Number(css.fontWeight),underline:css.textDecorationLine.includes("underline")};
  });
  const appearanceMatches=async span=>{
    await expect(span).toBeVisible({timeout:18000});
    await expect.poll(async()=> (await appearance(span)).underline).toBe(true);
    const values=await appearance(span);
    assert(values.weight>500);
    assert(!["transparent","rgba(0, 0, 0, 0)"].includes(values.background));
    assert.notEqual(values.foreground,values.background);
    return values;
  };
  const expected=await appearanceMatches(first);
  assert.notEqual(expected.foreground,originalColor);
  const current=await read();
  assert.deepEqual(current.runs[0],{offset:0,length:5,style:styled});
  const listState=await read(list);
  assert.equal(listState.text,"چای");
  assert.deepEqual(await write(listState,0,3,current.runs[0].style),{status:"formatted",blockId:list,offset:0,length:3});
  const persian=item.locator("affine-text > span").filter({hasText:"چای"}).first();
  assert.deepEqual(await appearanceMatches(persian),expected);
  // A list edit must not invalidate an unchanged paragraph.
  assert.deepEqual(await write(current,0,5,{background:null,underline:false,italic:true}),{status:"formatted",blockId,offset:0,length:5});
  await expect(first).toHaveCSS("font-style","italic");
  const cleared=await appearance(first);
  assert.equal(cleared.foreground,expected.foreground);
  assert(!cleared.underline);
  assert.notEqual(cleared.background,expected.background);
  if(mobile)await touch(persian);
  else await persian.click();
  await open(other);
  await expect(page.locator("editor-host").getByText("Outside the paragraph",{exact:true}).first()).toBeVisible({timeout:20000});
  await open(id);
  await expect(first).toHaveCSS("font-style","italic",{timeout:20000});
  assert.deepEqual(await appearanceMatches(persian),expected);
  assert.deepEqual((await read(list)).runs,[{offset:0,length:3,style:styled}]);
  const final=await read();
  assert.equal(final.text,original);
  assert.deepEqual(final.runs[0],{offset:0,length:5,style:{bold:true,italic:true,color:"blue"}});
  console.log("Native colors, rich text transfer, Unicode, stale edits, selective clearing and reopening passed",{mobile,fa});
}
