import assert from "node:assert/strict";

export async function testDirectories(page, expect, mobile, fa, touch = (element) => element.tap()) {
  const wait = { timeout: 35000 };
  const supported = await page.evaluate(() => {
    if (!capabilityFixture.foldersSupported()) throw Error("Missing file grant");
    return typeof window.showDirectoryPicker === "function";
  });
  const current = () => page.evaluate(() => capabilityFixture.folderCurrent().catch(e=>({code:e.code})));
  if (!supported) {
    console.log("Checking explicit unavailable on a platform without a persistent directory picker");
    assert.deepEqual(await current(), {code:"unavailable"});
    assert.equal(await page.evaluate(()=>capabilityFixture.folderSelect().catch(e=>e.code)),"unavailable");
    return;
  }
  const workspace = await page.evaluate(()=>capabilityFixture.workspace());
  const ready = async()=> {
    await page.waitForFunction(id => window.capabilityFixture?.workspace()?.id===id,workspace.id,wait);
    if(workspace.kind==="cloud") await expect.poll(()=>page.evaluate(()=>capabilityFixture.containsNotes([])),wait).toBe(true);
  };
  await ready();
  if(page.realDirectory) await page.realDirectory();
  const folder="Folder · آزمایش "+Date.now().toString(36);
  console.log("Testing read-only directory grants with a real origin-private folder and a simulated picker");
  // Native handles and IndexedDB are real. Replace only the interactive
  // operating system picker with a disposable origin-private test folder.
  const prepare=async()=>page.evaluate(async folder=>{
    const root=await navigator.storage.getDirectory();
    const dir=await root.getDirectoryHandle(folder,{create:true});
    const write=async(name,value)=>{
      const handle=await dir.getFileHandle(name,{create:true});
      const stream=await handle.createWritable();
      await stream.write(value);
      await stream.close();
    };
    await write("الف.txt","متن آزمایش");
    await write("b.txt","B");
    await dir.getDirectoryHandle("nested",{create:true});
    const before=Object.getOwnPropertyDescriptor(window,"showDirectoryPicker");
    window.directoryQA={write,restore(){if(before)Object.defineProperty(window,"showDirectoryPicker",before);else delete window.showDirectoryPicker;}};
    Object.defineProperty(window,"showDirectoryPicker",{configurable:true,value:async options=>{
      if(options.mode!=="read")throw Error("write mode not authorized");
      return dir;
    }});
  },folder);
  const review = async allow=>{
    await page.evaluate(()=>{
      window.folderFinished=false;
      window.folderResult=capabilityFixture.folderSelect().catch(e=>({code:e.code,message:e.message})).finally(()=>{window.folderFinished=true;});
    });
    const result=()=>page.evaluate(()=>window.folderResult);
    await page.waitForFunction(()=>window.folderFinished||document.querySelector('[role=alertdialog]'),null,wait);
    if(await page.evaluate(()=>window.folderFinished))assert.fail("Expected folder review, got "+JSON.stringify(await result()));
    const dialog=page.getByRole("alertdialog",{name:fa?"این پوشه به خاطر سپرده شود؟":"Remember this folder?"});
    await expect(dialog).toContainText(folder,wait);
    await expect(dialog).toContainText(workspace.id);
    await expect(dialog).not.toContainText("الف.txt");
    const button=allow ? dialog.locator(".ext-accept") : dialog.locator(".ext-close");
    if(mobile)await touch(button);
    else await button.press("Enter");
    await expect(dialog).toHaveCount(0,wait);
    return result();
  };
  const restore=()=>page.evaluate(()=>{window.directoryQA?.restore();delete window.directoryQA;});
  let id;
  try {
    await prepare();
    assert.equal(await current(),null);
    assert.equal(await review(false),null);
    assert.equal(await current(),null);
    const approved=await review(true);
    assert.deepEqual(Object.keys(approved).sort(),["id","name"],JSON.stringify(approved));
    id=approved.id;
    assert.equal(approved.name,folder);
    const expected={name:folder,id,permission:"granted"};
    assert.deepEqual(await current(),expected);
    if(process.argv.includes("--directory-reopen")){
      await restore();
      await page.reload({waitUntil:"domcontentloaded"});
      await ready();
      assert.deepEqual(await current(),expected);
      await prepare();
    }
    const list=cursor=>page.evaluate(([id,cursor])=>capabilityFixture.folderPage(id,cursor).catch(e=>e.code),[id,cursor]);
    const read=file=>page.evaluate(([id,file])=>capabilityFixture.folderRead(id,file).catch(e=>e.code),[id,file]);
    const {items,next}=await list();
    assert(next);
    assert.equal(items.length,1);
    const second=await list(next);
    assert.equal(second.items.length,1);
    assert.equal(await list(next),"stale");
    const files=[...items,...second.items];
    assert.deepEqual(files.map(f=>f.name).sort(),["b.txt","الف.txt"]);
    const selected=files.find(f=>f.name==="الف.txt");
    assert.deepEqual(Object.keys(selected).sort(),["lastModified","name","size"]);
    assert.deepEqual(await read(selected),{name:"الف.txt",text:"متن آزمایش"});
    assert.equal(await read({...selected,name:"nested/الف.txt"}),"invalid");
    await page.evaluate(id=>capabilityFixture.folderWatch(id),id);
    await page.evaluate(()=>directoryQA.write("الف.txt","Changed after the selection"));
    await expect.poll(()=>page.evaluate(()=>capabilityFixture.folderChanges()),wait).toContain("changed");
    assert.equal(await read(selected),"stale");
    assert.equal(await review(false),null);
    assert.deepEqual(await current(),expected);
    await page.evaluate(id=>capabilityFixture.folderForget(id),id);
    assert.equal(await current(),null);
    assert.equal(await list(),"stale");
    assert.equal(await read(selected),"stale");
    id=undefined;
  } finally {
    await page.evaluate(id=>{
      capabilityFixture.folderStop();
      if(id)return capabilityFixture.folderForget(id).catch(()=>{});
    },id);
    await restore();
  }
}
