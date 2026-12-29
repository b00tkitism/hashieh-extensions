import assert from "node:assert/strict";

export async function testContextMenus(page, expect, mobile, fa, touch=(node)=>node.tap()){
  const timeout=18000;
  const workspace=await page.evaluate(()=>capabilityFixture.workspace());
  const workspaceId=workspace.id;
  assert(await page.evaluate(()=>capabilityFixture.menusSupported()));
  if(workspace.kind==="cloud"){
    await expect.poll(()=>page.evaluate(()=>capabilityFixture.containsNotes([])),{timeout:30000}).toBe(true);
  }
  await page.evaluate(()=>capabilityFixture.workbenchRoute({kind:"all"}));
  if(!mobile && !(await page.evaluate(()=>capabilityFixture.workbenchLayout())).navigation)
    await page.evaluate(()=>capabilityFixture.workbenchSidebar("navigation",true));
  const targets=await page.evaluate(fa=>capabilityFixture.mountNavigationMenus(fa),fa);
  const title="org.example.capability-consumer · "+targets.label;
  const item=kind=>page.getByTestId("plugin-context-org.example.capability-consumer:"+kind+":inspect").filter({visible:true}).first();
  const button=section=>page.getByTestId("plugin-section-menu-"+section).filter({visible:true}).first();
  const actions=()=>page.evaluate(()=>capabilityFixture.navigationMenuCalls());
  const expected=[];
  const sent=async target=>{
    expected.push({...target,workspaceId});
    await expect.poll(actions,{timeout}).toEqual(expected);
  };
  const open=async target=>{
    await target.scrollIntoViewIfNeeded({timeout});
    if(mobile)await touch(target);
    else await target.click({timeout});
  };
  // React Virtuoso unmounts rows outside the visible range. The driver
  // scrolls the actual Home list, including in a populated workspace.
  const reveal=async target=>{
    if(mobile && !await target.isVisible()){
      const scroller=page.getByTestId("virtuoso-scroller").filter({visible:true}).last();
      await expect(scroller).toBeVisible({timeout});
      await scroller.evaluate(el=>{el.scrollTop=0;});
      for(let pageNumber=0;pageNumber<64;++pageNumber){
        await page.waitForTimeout(100);
        if(await target.isVisible())break;
        const end=await scroller.evaluate(el=>{
          if(el.scrollTop+el.clientHeight>=el.scrollHeight-1)return true;
          el.scrollTop+=el.clientHeight*.72;
          return false;
        });
        if(end)break;
      }
    }
    await expect(target).toBeVisible({timeout});
    await target.scrollIntoViewIfNeeded({timeout});
  };
  const choose=async kind=>{
    await expect(item(kind)).toHaveText(title,{timeout});
    await open(item(kind));
    await expect(item(kind)).toBeHidden({timeout});
  };
  try{
    if(targets.desktop){
      const tab=page.locator('[data-testid="split-view-label"][data-active=true]:visible').first();
      await expect(tab).toBeVisible({timeout});
      await page.chooseNativeTabMenu(tab,title,true);
      assert.deepEqual(await actions(),[]);
      const layout=await page.evaluate(()=>capabilityFixture.layoutState());
      const active=layout.tabs.find(t=>t.active);
      await page.chooseNativeTabMenu(tab,title,false);
      await sent({menu:"tab",version:layout.version,tab:active,paneId:active.panes.find(p=>p.active).id});
    }
    if(mobile){
      const tabs=page.locator("#app-tabs:visible");
      await touch(tabs.locator('[role="tab"][aria-label="home"]'));
    }
    const organize=button("organize");
    await reveal(organize);
    await expect(organize).toHaveAccessibleName(/.+/);
    if(!mobile){
      await organize.press("Enter");
      await expect(item("sidebar")).toBeVisible({timeout});
      await page.keyboard.press("Escape");
      await expect(item("sidebar")).toBeHidden();
      assert.deepEqual(await actions(),expected);
    }
    for(let i=0;i<2;i++){
      await open(organize);
      await choose("sidebar");
      await sent({menu:"sidebar",section:"organize"});
    }
    for(const [kind,name] of [["folder","organize"],["tag","tags"],["collection","collections"]]){
      const root=button(name).locator("xpath=ancestor::*[@data-collapsed][1]");
      await reveal(button(name));
      await expect(root).toBeVisible({timeout});
      if(await root.getAttribute("data-collapsed")==="true"){
        await open(mobile ? root.locator("button").first() : root.getByTestId("category-divider-collapse-button"));
      }
      const id=targets[kind];
      const node=page.getByTestId("navigation-panel-"+kind+"-"+id).filter({visible:true}).first();
      await reveal(node);
      if(mobile)await open(node.getByTestId("menu-trigger").first());
      else {
        await node.hover();
        await open(node.getByTestId("navigation-panel-tree-node-operation-button").first());
      }
      await choose(kind);
      await sent({menu:kind,id});
    }
  }finally{
    await page.evaluate(()=>capabilityFixture.closeNavigationMenus());
  }
  await expect(button("organize")).toBeHidden({timeout});
}
