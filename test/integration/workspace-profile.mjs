import assert from "node:assert/strict";

export async function testWorkspaceProfile(page,expect,mobile,fa,touch=(node)=>node.tap()){
 const timeout=30000;
 const ws=await page.evaluate(()=>capabilityFixture.workspace());
 const cloud=ws.kind==="cloud";
 assert(await page.evaluate(()=>capabilityFixture.profileSupported()));
 if(cloud)await expect.poll(()=>page.evaluate(()=>capabilityFixture.containsNotes([])),{timeout}).toBe(true);
 const read=(icon=false)=>page.evaluate(icon=>capabilityFixture.workspaceProfile(icon).catch(e=>({code:e.code,message:e.message})),icon);
 const open=()=>page.evaluate(()=>capabilityFixture.openProfile().catch(e=>({code:e.code,message:e.message})));
 const quota=()=>page.evaluate(()=>capabilityFixture.cloudLimits().catch(e=>({code:e.code,message:e.message})));
 const view=mobile?page.getByRole("dialog").filter({has:page.locator('[data-settings-target="workspace:preference"]')}):page.getByTestId("setting-modal");
 const input=view.getByTestId("workspace-name-input");
 const press=async b=>{
   await b.scrollIntoViewIfNeeded();
   if(mobile)await touch(b);
   else await b.press("Enter");
 };
 const show=async()=>{
   assert.deepEqual(await open(),{status:"opened"});
   await expect(input).toBeVisible({timeout});
   await expect(input).toBeEnabled({timeout});
   await expect(input).toHaveAccessibleName(/.+/);
 };
 const close=async()=>{
   if(mobile)await press(view.getByTestId("page-header-back"));else await page.keyboard.press("Escape");
   await expect(view).toHaveCount(0,{timeout});
 };
 const first=await read();
 assert.equal(first.id,ws.id,JSON.stringify(first));
 assert.equal(first.kind,ws.kind);
 assert.equal(first.role,"owner");
 assert(first.isOwner&&first.canEdit);
 const budget=await quota();
 if(cloud){
   assert.deepEqual(Object.keys(first.settings).sort(),["ai","documentEmbedding","publicSharing","urlPreview"]);
   assert(Object.values(first.settings).every(v=>typeof v==="boolean"));
   assert.deepEqual(Object.keys(budget).sort(),["account","workspace"],JSON.stringify(budget));
   for(const cap of [budget.account,budget.workspace]){
     assert([cap.capacityBytes,cap.usedBytes,cap.maxAttachmentBytes].every(n=>Number.isSafeInteger(n)&&n>=0));
     assert.equal(cap.remainingBytes,Math.max(0,cap.capacityBytes-cap.usedBytes));
   }
   assert.equal(typeof budget.workspace.readOnly,"boolean");
   if(budget.workspace.sharesOwnerCapacity)assert.equal(budget.account.usedBytes,budget.workspace.usedBytes);
   assert.doesNotMatch(JSON.stringify(budget),/token|plan|ownerUserId|copilot|credential/i);
 }else{
   assert.equal(first.settings,null);
   assert.equal(budget.code,"unavailable");
 }
 const title="آزمون · Workspace "+Date.now().toString(36);
 await show();
 await input.fill(title);
 assert.equal((await open()).code,"busy");
 await close();
 assert.equal((await read()).name,first.name);
 await show();
 const save=async value=>{
   await input.fill(value);
   const button=view.getByTestId("save-workspace-name");
   await expect(button).toBeEnabled();
   await expect(button).toBeInViewport({ratio:0.97,timeout:6000});
   await expect.poll(async()=>{const box=await button.boundingBox();
     const width=await page.evaluate(()=>innerWidth);
     return box && box.x>=-1&&box.x+box.width<=width+1 ? 'inside' : {box,width};
   }).toBe('inside');
   await press(button);
   if(mobile)await expect(view.locator('[data-compact="true"] [role=status]')).toHaveText(/.+/,{timeout});
   await expect.poll(async()=>{const p=await read();return p.name??p;},{timeout}).toEqual(value);
 };
 await save(title);
 const source=await page.evaluate(()=>{
   const c=document.createElement("canvas");
   c.width=256;c.height=128;
   const paint=c.getContext("2d");
   paint.fillStyle="#0777bb";paint.fillRect(0,0,256,128);
   return c.toDataURL("image/png").split(",")[1];
 });
 await view.getByTestId("upload-avatar").setInputFiles({
   name:"workspace.png",mimeType:"image/png",buffer:Buffer.from(source,"base64"),
 });
 await expect.poll(async()=>{const p=await read(true);return p.icon?.status??p;},{timeout}).toBe("ready");
 const icon=(await read(true)).icon;
 assert.equal(icon.type,"image/png");
 assert(icon.size>0&&icon.size<=128*1024);
 assert.equal(icon.width,128);
 assert.equal(icon.height,64);
 assert.deepEqual((await read()).icon,{status:"omitted"});
 if(first.name)await save(first.name);
 await close();
}
