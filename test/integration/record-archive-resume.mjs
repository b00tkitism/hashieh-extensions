import assert from "node:assert/strict";
import { archiveBoundary } from "./archive-boundary.mjs";

/** Requires two fresh disposable cloud workspaces and a distinct member. */
export async function testArchiveResume({page, expect, mobile, fa, openDestination, openMember}) {
  const ui = fa ? {
    authorize: "اعمال دسترسی به رکوردها",
    link: "افزودن پیوند",
    export: "ذخیره بایگانی",
    files: "بازیابی فایل‌ها",
    rows: "اعمال تغییرات",
  } : {
    authorize: "Apply record access",
    link: "Add link",
    export: "Save archive",
    files: "Restore files",
    rows: "Apply changes",
  };
  const begin = (name, ...args) => page.evaluate(([name,...args]) => {
    window.restoreDone = false;
    window.restoreResult = capabilityFixture[name](...args)
      .catch(error => ({failure:error.code ?? error.message}))
      .finally(() => {window.restoreDone=true;});
  },[name,...args]);
  const result = () => page.evaluate(() => window.restoreResult);
  async function accept(kind) {
    await page.waitForFunction(() => window.restoreDone || document.querySelector('[role="alertdialog"]'));
    if (await page.evaluate(() => window.restoreDone)) assert.fail("Missing " + kind + " review " + (await result())?.failure);
    const dialog = page.getByRole("alertdialog");
    const button = dialog.getByRole("button",{name:ui[kind],exact:true});
    await expect(button).toBeVisible();
    await button.scrollIntoViewIfNeeded();
    if(mobile) await button.tap();
    else await button.press("Enter");
    await expect(button).toHaveCount(0);
  }
  async function authorize(member) {
    await expect.poll(()=>page.evaluate(()=>capabilityFixture.containsNotes([])),{timeout:30000}).toBe(true);
    assert.equal(await page.evaluate(()=>capabilityFixture.recordPolicyVersion()),null);
    await begin("authorizeRestore", member);
    await accept("authorize");
    assert.match(await result(),/^[a-f0-9-]{36}$/);
  }
  await authorize();
  await begin("seedRestore");
  await accept("link");
  const source=await result();
  assert(source.edge);
  const boundary=await archiveBoundary(page,mobile?"mobile":"web",".affine-records");
  try{
    await begin("exportRecordArchive");
    boundary.arm();
    await accept("export");
    const summary=await result();
    assert.deepEqual([summary.records,summary.files,summary.relationships],[3,1,1]);
    const bytes=await boundary.read(summary);
    await openDestination();
    const {page:memberPage,id}=await openMember();
    assert(memberPage!==page && id);
    await authorize(id);
    const {replacement,asset}=await page.evaluate(root=>capabilityFixture.seedRestore(root),source.root);
    const ids=[
      {type:"parcelTree",from:source.root,to:replacement},
      {type:"sample",from:source.sample,to:asset},
    ];
    const select=async(mark,file=bytes)=>{
      await boundary.choose(file,()=>begin("openRestore",ids,mark));
      return result();
    };
    const start=await select();
    assert.equal(start.offset,0);
    await begin("resumeRows");
    await accept("files");
    await accept("rows");
    const mark=await result();
    assert.equal(mark.offset,2);
    // Drop the entire renderer. A new review must use current policy, the
    // selected archive and the separately supplied map.
    await page.reload({waitUntil:"domcontentloaded"});
    await page.waitForFunction(()=>window.capabilityFixture?.workspace()?.name==="Restore");
    const damaged=Buffer.from(bytes);
    damaged[damaged.length-1]^=1;
    assert.deepEqual(await select(mark,damaged),{failure:"invalid"});
    assert.deepEqual(await select(mark),mark);
    await begin("resumeRows");
    await accept("rows");
    const rows=await result();
    assert.equal(rows.offset,3);
    await begin("resumeLinks");
    await accept("link");
    const done=await result();
    assert.equal(done.links,1);
    // Lose the link receipt. Identical edges must not be proposed again.
    assert.deepEqual(await select(rows),rows);
    await begin("resumeLinks");
    await page.waitForFunction(()=>window.restoreDone || document.querySelector('[role="alertdialog"]'));
    assert.equal(await page.evaluate(()=>window.restoreDone),true);
    assert.deepEqual(await result(),done);
    const args=[source.root,source.leaf,replacement];
    const owner=await page.evaluate(args=>capabilityFixture.checkRestore(...args),[...args,asset]);
    assert.deepEqual([owner.items,owner.files,owner.visible,owner.parent,owner.title,owner.text],
      [3,1,"Existing",replacement,"نمونه","داده · restore"]);
    assert.equal(owner.links.length,1);
    assert.equal(owner.links[0].target,source.leaf);
    assert.notEqual(owner.links[0].id,source.edge);
    const peer=await memberPage.evaluate(args=>capabilityFixture.checkRestore(...args),args);
    assert.equal(peer.visible,"Existing");
    assert.equal(peer.items,1);
    assert.equal(peer.root,"permission_denied");
    assert.equal(peer.leaf,"permission_denied");
    console.log("Z21 resumed with fresh reviews, preserved the existing row and file, restored one mapped edge and enforced inherited scope on the second account");
  } finally {await boundary.cleanup();}
}
