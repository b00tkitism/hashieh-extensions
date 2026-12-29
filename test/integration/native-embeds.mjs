import assert from "node:assert/strict";

/** Check rendering and decisions outside the public consumer. No request in
 * this scenario needs a third-party service, including the declined website. */
export async function testNativeEmbeds(page,expect,mobile,fa,touch=b=>b.tap()){
  assert(await page.evaluate(()=>capabilityFixture.embedSupported()));
  if(process.argv.includes("--embeds")&&!mobile)await expect(page.locator("editor-host").first()).toBeVisible({timeout:18000});
  const cloud=await page.evaluate(()=>capabilityFixture.workspace().kind==="cloud");
  const ready=ids=>expect.poll(()=>page.evaluate(ids=>capabilityFixture.containsNotes(ids),ids),{timeout:30000}).toBe(true);
  if(cloud)await ready([]);
  const {id,target,other,parent,before}=await page.evaluate(()=>capabilityFixture.newEmbedsPage());
  if(cloud)await ready([id,target,other]);
  await page.evaluate(id=>capabilityFixture.goToNote(id),id);
  await expect(page.locator("editor-host").getByText("Keep this line",{exact:true}).first()).toBeVisible({timeout:18000});
  const block=(kind,props)=>({flavour:"affine:embed-"+kind,props});
  const sync=pageId=>block("synced-doc",{pageId,caption:"نمایش زنده"});
  const result=()=>page.evaluate(()=>window.embedResult);
  const review=async(input,ref)=>{
    await page.evaluate(({id,parent,before,input,ref})=>{
      const fixture=capabilityFixture;
      window.embedDone=false;
      window.embedResult=(ref?fixture.updateEmbed(id,ref,input):fixture.insertEmbed(id,parent,before,input))
        .catch(e=>({code:e.code??"error"}))
        .finally(()=>window.embedDone=true);
    },{id,parent,before,input,ref});
    await page.waitForFunction(()=>window.embedDone||document.querySelector('[role="alertdialog"]'),null,{timeout:16000});
    if(await page.evaluate(()=>window.embedDone))assert.fail("Unexpected response "+JSON.stringify(await result()));
    const dialog=page.getByRole("alertdialog",{name:ref?(fa?"محتوای جاسازی‌شده تغییر کند؟":"Change this embed?"):(fa?"جاسازی محتوا؟":"Add an embed?")});
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("میزبان");
    await expect(dialog).toContainText(ref?.blockId??parent);
    return dialog;
  };
  const cancel=async d=>{
    if(mobile)await touch(d.locator(".ext-close"));
    else await page.keyboard.press("Escape");
    assert.deepEqual(await result(),{status:"cancelled"});
  };
  const approve=async(d,update=false)=>{
    const label=update?(fa?"تغییر محتوای جاسازی‌شده":"Change embed"):(fa?"جاسازی":"Add embed");
    const button=d.getByRole("button",{name:label,exact:true});
    await button.scrollIntoViewIfNeeded();
    if(mobile)await touch(button);
    else await button.press("Enter");
    const answer=await result();
    assert.equal(answer.status,update?"updated":"inserted",JSON.stringify(answer));
    return answer.blockId;
  };
  const content=()=>page.evaluate(id=>capabilityFixture.readHistoryNote(id),id);
  const initial=await content();
  const address="https://github.com/example/cards/issues/42";
  const website=await review(block("github",{url:address}));
  await expect(website).toContainText(address);
  await cancel(website);
  const source=await review(sync(target));
  await expect(source).toContainText("برگهٔ مقصد");
  await cancel(source);
  assert.deepEqual(await content(),initial);
  const key=await approve(await review(sync(target)));
  const native=page.locator('editor-host [data-block-id="'+key+'"]').first();
  await expect(native).toContainText("برگهٔ مقصد",{timeout:17000});
  await expect(native).toContainText("A live paragraph");
  const state=await page.evaluate(({id,key})=>capabilityFixture.getEmbed(id,key),{id,key});
  assert.equal(state.block.props.pageId,target);
  const change=await review(sync(other),state);
  await expect(change).toContainText("برگهٔ مقصد");
  await expect(change).toContainText("Second target");
  assert.equal(await approve(change,true),key);
  await expect(native).toContainText("Second target",{timeout:17000});
  await expect(native).not.toContainText("برگهٔ مقصد");
  await expect(native).toContainText("Another live paragraph");
  await page.evaluate(id=>capabilityFixture.editHistoryNote(id,"Second target",""),other);
  await expect(native.locator(".affine-embed-synced-doc-editor-empty")).toBeVisible({timeout:12000});
  await page.evaluate(id=>capabilityFixture.editHistoryNote(id,"Live now","Fresh content"),other);
  await expect(native).toContainText("Fresh content",{timeout:12000});
  await expect(native).toContainText("Live now");
  assert.equal(await page.evaluate(({id,state,input})=>capabilityFixture.updateEmbed(id,state,input).catch(e=>e.code),{id,state,input:sync(target)}),"stale");
  const html="<p><strong>متن ساده</strong></p>";
  const fragment=await review(block("html",{html}));
  await expect(fragment).toContainText(html);
  await expect(fragment.getByText("متن ساده",{exact:true})).toHaveCount(0);
  const markup=await approve(fragment);
  const frame=page.locator('editor-host [data-block-id="'+markup+'"] iframe').first();
  await expect(frame).toBeVisible({timeout:12000});
  await expect(frame.contentFrame().locator("strong")).toHaveText("متن ساده");
  await expect(page.locator("editor-host").getByText("Keep this line",{exact:true}).first()).toBeVisible();

  if(!cloud && !mobile && !process.argv.includes("--embeds")){
    // Keep every provider request inside the browser test. The first preview
    // deliberately finishes after the approved replacement.
    const share=k=>"https://docs.google.com/document/d/qa"+k+"/edit?usp=sharing";
    const source=block("iframe",{url:share(1)});
    const replacement=block("iframe",{url:share(2)});
    const release=Promise.withResolvers();
    const seen=[];
    const served=[];
    const local=async route=>{
      const req=route.request();
      const url=req.url();
      const headers={"access-control-allow-origin":new URL(page.url()).origin,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"content-type,x-affine-version","access-control-allow-credentials":"true"};
      if(req.method()==="OPTIONS")return route.fulfill({status:200,headers});
      if(url.includes("link-preview")){
        const src=req.postDataJSON().url;
        seen.push(src);
        if(src===share(1))await release.promise;
        return route.fulfill({headers,json:{url:src,title:src===share(1)?"Old document":"New document"}}).catch(()=>{});
      }
      if(url.startsWith("https://docs.google.com/")){
        served.push(url);
        return route.fulfill({contentType:"text/html",body:"<p>Preview "+(url===share(2)?2:1)+"</p>"});
      }
      return route.fallback();
    };
    const mask=/^https:\/\/docs\.google\.com\/|\/link-preview(?:[/?]|$)/;
    await page.route(mask,local);
    try{
      const k=await approve(await review(source));
      const websiteFrame=page.locator('editor-host [data-block-id="'+k+'"] iframe').first();
      await expect.poll(()=>seen.includes(share(1))).toBe(true);
      const old=await page.evaluate(({id,k})=>capabilityFixture.getEmbed(id,k),{id,k});
      assert.equal(await approve(await review(replacement,old),true),k);
      await expect(websiteFrame).toHaveAttribute("src",share(2),{timeout:12000});
      await websiteFrame.scrollIntoViewIfNeeded();
      await expect(websiteFrame.contentFrame().locator("p")).toHaveText("Preview 2");
      release.resolve();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
      await expect(websiteFrame).toHaveAttribute("src",share(2));
      await expect(websiteFrame.contentFrame().locator("p")).toHaveText("Preview 2");
      assert(seen.includes(share(2)));
      assert(!served.includes(share(1)));
      console.log("The website iframe kept the approved target after the previous preview returned late");
    }finally{
      release.resolve();
      await page.unroute(mask,local);
    }
  }
  console.log("Declined website, live synced-note insert and update, stale rejection and inert HTML rendering passed");
}
