import assert from "node:assert/strict";

/** An independent public SDK fixture contributes to the app's global search.
 * Only the external driver inspects and operates native controls. */
export async function testGlobal(page,expect,mobile,fa,touch=button=>button.tap(),hasRemote){
  if(process.argv.includes('--combined-only'))return testCombined(page,expect,hasRemote);
  const ws=await page.evaluate(()=>capabilityFixture.workspace());
  if(mobile){
    const home=page.locator('input[type="search"]').first();
    if(!(await home.isVisible())){
      const url=new URL(page.url());
      const route="/workspace/"+ws.id+"/home";
      if(url.hash.startsWith("#/"))url.hash="#"+route;
      else {url.pathname=route;url.hash="";}
      await page.evaluate(href=>{
        history.pushState({},"",href);
        window.dispatchEvent(new PopStateEvent("popstate"));
      },url.href);
      await page.waitForFunction(id=>window.capabilityFixture?.workspace()?.id===id,ws.id,{timeout:8000});
    }
    await expect(home).toBeVisible({timeout:20000});
    await touch(home.locator('..'));
  }
  assert(await page.evaluate(()=>capabilityFixture.globalSupported()));
  const note=await page.evaluate(()=>capabilityFixture.create("دفتر آزمایش"));
  if(ws.kind==="cloud"){
    await expect.poll(()=>page.evaluate(note=>capabilityFixture.containsNotes([note]),note),{timeout:30000}).toBe(true);
  }
  await page.evaluate(id=>capabilityFixture.enableResults(id),note);
  if(!mobile){
    if(process.argv.includes('--global')){
      await expect(page.locator("editor-host").first()).toBeVisible({timeout:17000});
      await page.getByTestId("slider-bar-quick-search-button").click({timeout:10000});
    }else await page.keyboard.press('Control+k');
  }
  const input=page.locator(mobile?'[data-testid="search-header"] input':'[data-testid="cmdk-quick-search"] input').first();
  await expect(input).toBeVisible({timeout:10000});
  const read=()=>page.evaluate(()=>capabilityFixture.resultState());
  const panel=page.getByRole("region",{name:"نتایج آزمایش"});
  const button=label=>panel.getByRole("button",{name:label,exact:true});
  const use=async b=>{
    await b.scrollIntoViewIfNeeded();
    if(mobile)await touch(b);
    else await b.press("Enter");
  };
  const filter=panel.getByRole("combobox");
  const next=button(fa?"نتایج بیشتر":"More results");
  const back=button(fa?"نتایج قبلی":"Previous results");
  const first=panel.getByRole("article",{name:"نتیجهٔ مستقل"});
  const choose=button("انتخاب");
  const allowed=panel.getByText("Available reference",{exact:true});
  const query="آزمایش";
  await input.fill('slow');
  await expect.poll(async()=>(await read()).queries.includes("slow"),{timeout:12000}).toBe(true);
  await input.fill(query);
  await expect(first).toBeVisible({timeout:15000});
  await expect.poll(async()=>(await read()).stopped).toBe(1);
  await expect(first).toContainText("Preview <b>literal</b> & متن");
  await expect(first.locator("b")).toHaveCount(0);
  await expect(allowed).toBeVisible();
  assert(!/Old query|Hidden snippet|Restricted title/.test(await panel.innerText()));
  assert.deepEqual((await read()).selected,[]);
  await use(next);
  await expect(panel).toContainText("Second record");
  {
    const before=(await read()).queries.length;
    await page.evaluate(()=>capabilityFixture.refreshPeer());
    await expect(page.getByRole("region",{name:"Peer results"})).toContainText(fa?"نتیجه‌ای یافت نشد":"No matches");
    await expect(panel).toContainText("Second record");
    assert.equal((await read()).queries.length,before);
  }
  await use(back);
  await expect(first).toBeVisible();
  if(mobile){
    await page.evaluate(()=>capabilityFixture.holdNext());
    await use(choose);
    await page.waitForFunction(()=>capabilityFixture.held(),null,{timeout:7000});
    await input.fill("changed");
    await page.evaluate(()=>capabilityFixture.resume());
    await expect(first).toHaveCount(0);
    assert.deepEqual((await read()).selected,[]);
    await input.fill(query);
    await expect(first).toBeVisible();
  }
  await filter.selectOption("past");
  await expect(panel).toContainText("نتیجهٔ قدیمی");
  await expect(first).toHaveCount(0);
  await page.evaluate(()=>capabilityFixture.updateResult());
  await use(choose);
  await expect(panel).toContainText(fa?"نتایج تغییر کرده‌اند":"Results changed");
  assert.deepEqual((await read()).selected,[]);
  await use(button(fa?"تلاش دوباره":"Try again"));
  await use(choose);
  await expect.poll(async()=>(await read()).selected).toEqual(["prior"]);
  await expect(choose).toBeDisabled();
  await filter.selectOption("");
  await expect(allowed).toBeVisible();
  await page.evaluate(note=>capabilityFixture.hideResult(note),note);
  await expect(allowed).toHaveCount(0);
  await page.evaluate(()=>capabilityFixture.refreshResults());
  await expect(first).toBeVisible();
  await expect(allowed).toHaveCount(0);
  await input.fill("");
  await expect(panel).toHaveCount(0);
  await input.fill(query);
  await expect(first).toBeVisible();
  await page.evaluate(()=>capabilityFixture.stopResults());
  await expect(panel).toHaveCount(0);
  const target=await page.evaluate(()=>capabilityFixture.create("Opened from search"));
  if(ws.kind==="cloud"){
    await expect.poll(()=>page.evaluate(id=>capabilityFixture.containsNotes([id]),target),{timeout:30000}).toBe(true);
  }
  await page.evaluate(id=>capabilityFixture.enableResults(id),target);
  await expect(allowed).toBeVisible({timeout:15000});
  await use(button("Open note"));
  await expect.poll(()=>page.evaluate(()=>capabilityFixture.workspace().activeDocId),{timeout:15000}).toBe(target);
  await expect(input).not.toBeVisible({timeout:5000});
  await page.evaluate(()=>capabilityFixture.stopResults());
  console.log("Native global search showed independent results, filters, previews and actions, removed Trash and rejected stale choices");
  await testCombined(page,expect,hasRemote);
}
async function testCombined(page,expect,hasRemote){
  assert(await page.evaluate(()=>capabilityFixture.combinedSupported()));
  const {enriched,direct}=await page.evaluate(()=>capabilityFixture.makeSupplement());
  const collect=async()=>{
    const rows=[];
    let cursor;
    do{
      const answer=await page.evaluate(c=>capabilityFixture.combined(c),cursor);
      assert(answer.items.length<=1);
      if (hasRemote === false) assert.equal(answer.unavailable,"remote");
      if (hasRemote === true) assert.equal(answer.unavailable,undefined);
      rows.push(...answer.items);
      cursor=answer.cursor;
      assert(rows.length<=2);
    }while(cursor);
    return rows;
  };
  await expect.poll(async()=>({asked:await page.evaluate(()=>capabilityFixture.contributions())>0,matches:(await collect()).length}),{timeout:32000}).toEqual({asked:true,matches:2});
  const rows=await collect();
  assert.deepEqual(new Set(rows.map(item=>item.docId)),new Set([enriched,direct]));
  assert(rows.find(item=>item.docId===enriched).blockContent.includes("lilactelescope"));
  await page.evaluate(id=>capabilityFixture.hideResult(id),enriched);
  await expect.poll(async()=>(await collect()).map(x=>x.docId)).toEqual([direct]);
  await page.evaluate(()=>capabilityFixture.stopSupplement());
  console.log("Combined search found native and provider-only text, paged without duplicates and removed the trashed match");
}
