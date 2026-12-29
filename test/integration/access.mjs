// A separately compiled stable-tier consumer against real app builds.
// npm run test:access -- ../affine [--webkit] [--mobile] [--fa]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { buildConsumer } from "../fixtures/build-consumer.mjs";
import { editorChecks } from "./editor-checks.mjs";
import { testOutline } from "./outline.mjs";
import { testBacklinks } from "./backlinks.mjs";
import { testFind } from "./find-in-page.mjs";

const checkout = resolve(process.argv[2] ?? "../affine");
const mobile = process.argv.includes("--mobile");
const fa = process.argv.includes("--fa");
const safari = process.argv.includes("--webkit");
const { chromium, webkit, devices, expect } = createRequire(
  join(checkout, "package.json"),
)("@playwright/test");
const { catalogEntry, savedApproval } = await import(
  pathToFileURL(
    join(checkout, "packages/frontend/plugin-host/test/catalog-fixture.mjs"),
  )
);
const app = resolve(
  checkout,
  "packages/frontend/apps",
  mobile ? "mobile" : "web",
);
const dist = resolve(app, "dist");
const { version } = JSON.parse(await readFile(join(app, "package.json")));
const origin = "https://app.example.test";
const manifest = {
  ...JSON.parse(
    await readFile(
      new URL("../fixtures/access-manifest.json", import.meta.url),
      "utf8",
    ),
  ),
  engines: { affine: "~" + version },
  activation: ["onDoc"],
};
const { id } = manifest;
const script = await buildConsumer();
const settings = await readFile(new URL("../fixtures/access-settings.json",import.meta.url),"utf8");
const entry = catalogEntry(id, {
  "affine-plugin.json": JSON.stringify(manifest),
  [manifest.main]: script,
  "settings.json":settings,
});
const additional = [];
if (process.argv.includes("--isolated") || process.argv.includes("--isolated-only"))
  additional.push((await import("../fixtures/isolated-package.mjs")).isolatedPackage());
const crossNotes = process.argv.includes("--cross-workspace-notes") || process.argv.includes("--cross-workspace-notes-only");
if (crossNotes || process.argv.includes("--workspace-extension-policy") || process.argv.includes("--workspace-extension-policy-only") || process.argv.includes("--scoped-notes") || process.argv.includes("--scoped-notes-only"))
  additional.push(await (await import("../fixtures/scoped-notes-package.mjs")).scopedPackage(undefined, crossNotes));
const descriptors = additional.map(({manifest, files}) => ({
  ...catalogEntry(manifest.id, files),
  requiredFeatures: manifest.requiredFeatures,
}));
const config = {
  version,
  baseUrl: origin,
  name: "Example",
  type: "Selfhosted",
  initialized: true,
  features: ["LocalWorkspace"],
  calendarProviders: [],
  oauthProviders: [],
  credentialsRequirement: { password: { minLength: 8, maxLength: 32 } },
};

// On Linux, headless WebKit provides only a plain-text pasteboard.
const richPaste = safari && process.argv.includes("--clipboard-transfer");
const browser = await (safari ? webkit : chromium).launch({headless: !richPaste});
const context = await browser.newContext(
  mobile
    ? devices[safari ? "iPhone 14" : "Pixel 5"]
    : { viewport: { width: 1366, height: 840 } },
);
const page = await context.newPage();
try {
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (event) => {
    if (
      event.type() === "error" &&
      !/404|INTERNAL_SERVER_ERROR/.test(event.text())
    )
      console.log(event.text().slice(0, 200));
    if(process.argv.includes("--blocks-only") && event.text().includes("NotFoundError"))errors.push(event.text());
  });
  await page.addInitScript(
    ({ id, origin, approval, lang, extra }) => {
      if (window !== top || localStorage.getItem("profile")) return;
      localStorage.setItem("profile", "created");
      localStorage.setItem("app_config", '{"onBoarding":false}');
      localStorage.setItem("disableSharedWorker", "true");
      localStorage.setItem("global-cache:i18n_lng", JSON.stringify(lang));
      localStorage.setItem(
        "extensions:local:affine:trusted-plugin-server",
        origin,
      );
      localStorage.setItem("extensions:local:enabled:" + id, approval);
      for (const [other, saved] of extra)
        localStorage.setItem("extensions:local:enabled:" + other, saved);
    },
    {
      id,
      origin,
      approval: savedApproval(origin, entry),
      extra: descriptors.map(item => [item.id, savedApproval(origin, item)]),
      lang: fa ? "fa" : "en",
    },
  );
  await page.context().route(/^https?:/, async (route) => {
    const { origin: host, pathname: name } = new URL(route.request().url());
    if (host !== origin) return route.abort();
    if (name === "/api/auth/session" || name === "/api/auth/methods")
      return route.fulfill({ json: {} });
    if (name === "/graphql")
      return route.fulfill({
        json: { data: { currentUser: null, serverConfig: config } },
      });
    if (name === "/plugins/index.json") return route.fulfill({ json: [entry, ...descriptors] });
    for (const { manifest: item, files } of additional) {
      const prefix = "/plugins/" + item.id + "/";
      if (!name.startsWith(prefix)) continue;
      const file = name.slice(prefix.length);
      if (Object.hasOwn(files, file))
        return route.fulfill({
          contentType: file.endsWith(".json") ? "application/json" : "text/javascript",
          body: files[file],
        });
    }
    if (name === "/plugins/" + id + "/affine-plugin.json")
      return route.fulfill({ json: manifest });
    if (name === "/plugins/"+id+"/settings.json")return route.fulfill({contentType:"application/json",body:settings});
    if (name === "/plugins/" + id + "/" + manifest.main)
      return route.fulfill({ contentType: "text/javascript", body: script });
    if (name.startsWith("/api/") || name.startsWith("/plugins/"))
      return route.fulfill({ status: 404 });
    const path = resolve(dist, extname(name) ? "." + name : "index.html");
    assert(path.startsWith(dist + sep));
    return route.fulfill({ path }).catch(() => route.fulfill({ status: 404 }));
  });
  const ready = async () => {
    await page.waitForFunction(() => window.capabilityFixture?.workspace()?.id);
    await page.locator("affine-paragraph").first().waitFor();
  };
  if(!safari && process.argv.includes("--clipboard-transfer"))
    await page.context().grantPermissions(["clipboard-write"],{origin});
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await ready();
  const ws = await page.evaluate(() => capabilityFixture.workspace());
  assert.equal(ws.kind, "local");
  if(await editorChecks(page,expect,mobile,fa)) {
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes("--embeds-only")) {
    const {testNativeEmbeds}=await import("./native-embeds.mjs");
    await testNativeEmbeds(page,expect,mobile,fa);
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes("--blocks-only")) {
    const {testNativeBlocks}=await import("./native-blocks.mjs");
    await testNativeBlocks(page,expect);
    assert.deepEqual(errors,[]);
  }else if(process.argv.includes("--global-only")) {
    const {testGlobal}=await import("./global-search.mjs");
    await testGlobal(page,expect,mobile,fa);
    assert.deepEqual(errors,[]);
  } else if(process.argv.includes("--find-only")) {
    await testFind(page,expect,mobile,fa);
    assert.deepEqual(errors,[]);
  } else if(process.argv.includes("--editor-only")) {
    await testOutline(page,expect,mobile);
  await testBacklinks(page,expect,mobile,fa);
  await testFind(page,expect,mobile,fa);
    assert.deepEqual(errors,[]);
  } else {
  assert(await page.evaluate(() => capabilityFixture.catalogSupported()));
  const catalog = await page.evaluate(() => capabilityFixture.catalog({ limit: 1 }));
  assert.equal(catalog.status, "ready");
  assert.equal(catalog.source, "local");
  assert.deepEqual(await page.evaluate(() => capabilityFixture.catalog({ limit: 1, waitMs: 0 })), catalog);
  assert.equal(catalog.items.length, 1);
  assert(catalog.items[0].id);
  assert.equal(catalog.items[0].trashed, false);
  const folderLinks = await page.evaluate(() => capabilityFixture.createFolderLinks());
  const linksInFolder = () => page.evaluate(
    (id) => capabilityFixture.folderEntries(id), folderLinks.folder,
  );
  const tagLink = { id: folderLinks.first, kind: "tag", targetId: folderLinks.tag };
  const collectionLink = { id: folderLinks.last, kind: "collection", targetId: folderLinks.collection };
  assert.deepEqual(await linksInFolder(), [tagLink,collectionLink]);
  assert(await page.evaluate(()=>capabilityFixture.rulesSupported()));
  const manualId=catalog.items[0].id;
  const taggedId=await page.evaluate(()=>capabilityFixture.create("فهرست مطالعه"));
  const matchingIds=[manualId,taggedId].sort();
  const expression=[{type:'system',key:'tags',method:'include-all',value:folderLinks.tag}];
  const ruleTest=await page.evaluate(async({links,manual,tagged,filters})=>{
    const f=capabilityFixture;
    const id=links.collection;
    await f.prepareRules(id,links.tag,manual,tagged);
    const previous=await f.rules(id);
    const first=await f.previewCollection(id,filters,undefined,1);
    const rest=await f.previewCollection(id,filters,first.nextAfter);
    const during=await f.collectionDocs(id);
    const applied=await f.updateRules(previous,filters);
    const stale=await f.updateRules(previous,[]).then(()=>false,e=>e.code);
    return {previous,items:[...first.items,...rest.items],during,applied,stale};
  }, {links:folderLinks,manual:manualId,tagged:taggedId,filters:expression});
  assert.deepEqual(ruleTest.previous.filters,[]);
  assert.deepEqual(ruleTest.items,matchingIds);
  assert.deepEqual(ruleTest.during,[manualId]);
  assert.deepEqual(ruleTest.applied.filters,expression);
  assert.equal(ruleTest.stale,'stale');
  assert(await page.evaluate(()=>capabilityFixture.layoutSupported()));
  const layout = await page.evaluate(async () => {
    const f=capabilityFixture;
    const id=await f.addRating();
    const fields=(await f.layout()).items;
    const rating=fields.find(field=>field.id===id);
    const created=fields.find(field=>field.id==='createdAt');
    const changed=await f.arrange(rating,{before:fields[0],show:'hide-when-empty'});
    const stale=await f.arrange(rating,{show:'always-hide'}).then(()=>false,e=>e.code);
    const first=await f.layout(undefined,1);
    const next=await f.layout(first.nextAfter,1);
    return {id,created,changed,stale,first:first.items[0],next:next.items[0].id,previous:fields[0].id};
  });
  assert(layout.created.readOnly && layout.created.name);
  assert.equal(layout.first.name,'امتیاز');
  assert.equal(layout.first.show,'hide-when-empty');
  assert(layout.first.operators.includes('≥'));
  assert.deepEqual(layout.first,layout.changed);
  assert.equal(layout.stale,'stale');
  assert.equal(layout.next,layout.previous);
  assert(await page.evaluate(()=>capabilityFixture.favoritesSupported()));
  const favorites = await page.evaluate(async ({tag,folder,collection,doc})=>{
    const f=capabilityFixture;
    const a=await f.addFavorite({kind:'collection',targetId:collection});
    const b=await f.addFavorite({kind:'doc',targetId:doc});
    const c=await f.addFavorite({kind:'folder',targetId:folder},{after:b});
    const d=await f.addFavorite({kind:'tag',targetId:tag},{before:a});
    const moved=await f.moveFavorite(a,{before:b});
    const stale=await f.removeFavorite(a).then(()=>false,e=>e.code);
    const first=await f.favorites(undefined,2);
    const second=await f.favorites(first.nextAfter,2);
    return {moved,b,c,d,stale,items:[...first.items,...second.items]};
  },{...folderLinks,doc:catalog.items[0].id});
  assert.equal(favorites.stale,'stale');
  assert.deepEqual(favorites.items,[favorites.moved,favorites.b,favorites.c,favorites.d]);
  await page.reload({waitUntil:"domcontentloaded"});
  await ready();
  assert.deepEqual(await linksInFolder(), [tagLink,collectionLink]);
  const restoredRules = await page.evaluate(async id=>{
    const f=capabilityFixture;
    const state=await f.rules(id);
    const before=(await f.collectionDocs(id)).sort();
    await f.updateRules(state,[]);
    const after=await f.collectionDocs(id);
    return {filters:state.filters,before,after};
  },folderLinks.collection);
  assert.deepEqual(restoredRules,{filters:expression,before:matchingIds,after:[manualId]});
  console.log("Collection preview kept picked notes, synced filters survived reload and clearing preserved manual members");
  if (!mobile) {
    // The test driver opens the real editor while the independent SDK
    // consumer changes the saved rules. The consumer never reads the DOM.
    const id=folderLinks.collection;
    const nav=page.getByTestId("navigation-panel-collections");
    const item=nav.getByTestId("navigation-panel-collection-"+id);
    const save=page.getByTestId("save-collection");
    const editor=page.getByRole("dialog").filter({has:save});
    const openEditor=async ()=>{
      if (!await item.isVisible()) await nav.getByTestId("category-divider-collapse-button").click({timeout:6000});
      await item.getByText("Reading",{exact:true}).first().click({button:"right",timeout:6000});
      await page.getByText(fa?"ویرایش مجموعه":"Edit collection",{exact:true}).click({timeout:6000});
      await expect(save).toBeVisible();
    };
    const replaceRules=filters=>page.evaluate(async ({id,filters})=>{
      const f=capabilityFixture;
      return f.updateRules(await f.rules(id),filters);
    },{id,filters});
    const readRules=()=>page.evaluate(id=>capabilityFixture.rules(id),id);
    await openEditor();
    await expect(editor.getByTestId("edit-collection-pages-button")).toBeVisible();
    const saved=await replaceRules(expression);
    await save.click();
    await expect(save).toHaveCount(0);
    assert.deepEqual(await readRules(),saved);
    await openEditor();
    const condition=editor.locator('[data-type="system"]').filter({has:page.getByTestId('filter-value')});
    await expect(condition).toHaveCount(1);
    await condition.hover();
    await condition.locator(":scope > div:last-child").click();
    await expect(condition).toHaveCount(0);
    const remote=await replaceRules([{type:'system',key:'favorite',method:'is',value:'true'}]);
    await save.focus();
    await page.keyboard.press("Enter");
    const alert=editor.getByRole("alert");
    await expect(alert).toContainText(fa?"پیش‌نویس":"Your draft");
    assert.deepEqual(await readRules(),remote);
    await expect(condition).toHaveCount(0);
    await editor.getByText(fa?"تنظیم مجدد":"Reset",{exact:true}).click();
    await expect(alert).toHaveCount(0);
    await expect(condition).toHaveCount(1);
    await save.click();
    await expect(save).toHaveCount(0);
    assert.deepEqual(await readRules(),remote);
    await replaceRules([]);
    console.log("The collection editor retained a concurrent change and offered recovery for a conflicting draft");
  }
  const restoredLayout = await page.evaluate(async()=> (await capabilityFixture.layout(undefined,1)).items[0]);
  assert.equal(restoredLayout.id,layout.id);
  assert.equal(restoredLayout.show,'hide-when-empty');
  console.log("Property order and visibility survived reload, with stale edits refused");
  const afterReload = await page.evaluate(async () => (await capabilityFixture.favorites(undefined,4)).items);
  assert.deepEqual(afterReload.map(({targetId})=>targetId),favorites.items.map(({targetId})=>targetId));
  for (const entry of afterReload) {
    assert.equal(await page.evaluate(entry=>capabilityFixture.removeFavorite(entry),entry),'removed');
  }
  assert.equal(await page.evaluate(entry=>capabilityFixture.removeFavorite(entry),afterReload[0]),'absent');
  console.log("Mixed personal favorites retained order on reload and rejected a stale remove");
  const detachLink = (link) => page.evaluate(
    ([folder,entry]) => capabilityFixture.removeLink(folder,entry),
    [folderLinks.folder,link],
  );
  assert.equal(await detachLink(tagLink), "removed");
  assert.equal(await detachLink(tagLink), "absent");
  assert.deepEqual(await linksInFolder(), [collectionLink]);
  assert.equal(await detachLink(collectionLink), "removed");
  assert.deepEqual(await linksInFolder(), []);
  assert.deepEqual(await page.evaluate(
    ({tag,collection}) => capabilityFixture.linkedTargets(tag,collection), folderLinks,
  ), ["بررسی", "Reading"]);
  console.log("Ordered tag and collection links survived reload and removal kept both targets");
  assert(await page.evaluate(()=>capabilityFixture.templatesSupported()));
  const templateId=await page.evaluate(tag=>capabilityFixture.makeTemplate(tag),folderLinks.tag);
  const templateState=id=>page.evaluate(id=>capabilityFixture.templateState(id),id);
  const templateBefore=await templateState(templateId);
  assert.equal(templateBefore.template,true);
  assert.deepEqual(templateBefore.plan,{week:1});
  assert.equal(templateBefore.title,"برنامه هفتگی");
  assert.deepEqual(templateBefore.tags,[folderLinks.tag]);
  const fromTemplate=await page.evaluate(id=>capabilityFixture.applyTemplate(id),templateId);
  assert.notEqual(fromTemplate,templateId);
  const appliedTemplate=await templateState(fromTemplate);
  assert.notEqual(appliedTemplate.block,templateBefore.block);
  assert.deepEqual(appliedTemplate,{
    block:appliedTemplate.block,plan:{week:1},title:"",template:false,tags:[],favorite:false,mode:"edgeless",
  });
  assert.equal(await page.evaluate(id=>capabilityFixture.applyTemplate(id).catch(e=>e.code),fromTemplate),"invalid");
  await page.reload({waitUntil:"domcontentloaded"});
  await ready();
  await expect.poll(async()=>page.evaluate(async id=>{
    const page=await capabilityFixture.catalog({waitMs:5000});
    return page.items?.some(item=>item.id===id);
  },fromTemplate),{timeout:20000}).toBe(true);
  assert.deepEqual(await templateState(templateId),templateBefore);
  assert.deepEqual(await templateState(fromTemplate),appliedTemplate);
  console.log("The new template note retained remapped records after reload without inheriting the template title or tags");
  assert(await page.evaluate(()=>capabilityFixture.defaultsSupported()));
  const getDefaults=()=>page.evaluate(()=>capabilityFixture.defaults());
  const initialDefaults=await getDefaults();
  assert.deepEqual(initialDefaults.page,{status:"none"});
  assert.deepEqual(initialDefaults.journal,{status:"none"});
  const promptDefaults=async ()=>{
    await page.evaluate(({ref,id})=>{
      window.defaultOutcome=undefined;
      window.defaultResult=capabilityFixture.requestDefaults(ref,{page:id,enabled:true})
        .catch(e=>e.code).then(value=>window.defaultOutcome=value);
    },{ref:initialDefaults,id:templateId});
    await page.waitForFunction(()=>window.defaultOutcome||document.querySelector('[role=alertdialog]'));
    assert.equal(await page.evaluate(()=>window.defaultOutcome),undefined);
    const dialog=page.getByRole("alertdialog",{name:fa?"الگوهای پیش‌فرض شما تغییر کنند؟":"Change your default templates?"});
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(templateId);
    await expect(dialog).toContainText("برنامه هفتگی");
    await expect(dialog).toContainText(fa?"استفادهٔ خودکار پس از ذخیره":"Automatic use after saving");
    assert.equal(await dialog.evaluate(el=>getComputedStyle(el).direction),fa?"rtl":"ltr");
    assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(!mobile)await expect(dialog.locator(".ext-button")).toBeFocused();
    return dialog;
  };
  const cancelDefaults=await promptDefaults();
  if(mobile)await cancelDefaults.locator(".ext-close").tap();
  else await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(()=>window.defaultResult),"cancelled");
  assert.deepEqual(await getDefaults(),initialDefaults);
  const allowDefaults=await promptDefaults();
  const allow=allowDefaults.getByRole("button",{name:fa?"ذخیرهٔ پیش‌فرض‌های من":"Save my defaults",exact:true});
  await allow.evaluate(el=>el.click());
  await expect(allowDefaults).toBeVisible();
  if(mobile)await allow.tap();
  else {await allow.focus();await page.keyboard.press("Enter");}
  const choice=await page.evaluate(()=>window.defaultResult);
  assert.deepEqual(choice.page,{status:"set",id:templateId});
  assert.equal(choice.enabled,true);
  assert.notEqual(choice.version,initialDefaults.version);
  assert.equal(await page.evaluate(ref=>capabilityFixture.requestDefaults(ref,{enabled:false}).catch(e=>e.code),initialDefaults),"stale");
  await page.reload({waitUntil:"domcontentloaded"});
  await ready();
  const active=await getDefaults();
  assert.deepEqual(active.page,choice.page);
  assert.equal(active.enabled,true);
  const journalCopy=await page.evaluate(()=>capabilityFixture.ensureJournal("2026-07-14"));
  const journalState=await templateState(journalCopy);
  assert.notEqual(journalState.block,templateBefore.block);
  assert.deepEqual(journalState.plan,templateBefore.plan);
  assert.equal(journalState.title,"2026-07-14");
  console.log("Personal template approval, cancellation, stale replay and journal fallback survived reload");
  assert(await page.evaluate(()=>capabilityFixture.noteAppearanceSupported()));
  const palette=await page.evaluate(()=>capabilityFixture.noteIcons());
  assert(palette.names.includes("BagPanel"));
  assert(palette.colors.includes("blue"));
  const appearance=id=>page.evaluate(id=>capabilityFixture.noteAppearance(id),id);
  const changeAppearance=(state,patch)=>page.evaluate(({state,patch})=>capabilityFixture.changeNoteAppearance(state,patch),{state,patch});
  const nativeLook=await appearance(fromTemplate);
  const icon={type:"affine-icon",name:"BagPanel",color:"blue"};
  const changedLook=await changeAppearance(nativeLook,{icon,pageWidth:"fullWidth",whiteboardTheme:"dark"});
  assert.equal(changedLook.whiteboardTheme,"dark");
  assert.equal(changedLook.pageWidth,"fullWidth");
  assert.deepEqual(changedLook.icon,icon);
  assert.equal(await page.evaluate(state=>capabilityFixture.changeNoteAppearance(state,{icon:null}).catch(e=>e.code),nativeLook),"stale");
  await page.reload({waitUntil:"domcontentloaded"});
  await ready();
  const afterAppearance=await appearance(fromTemplate);
  assert.deepEqual(afterAppearance,{...changedLook,version:afterAppearance.version});
  const emoji={type:"emoji",unicode:"👩🏽‍💻"};
  const switchedLook=await changeAppearance(afterAppearance,{icon:emoji,pageWidth:null});
  assert.deepEqual(switchedLook.icon,emoji);
  assert.equal(switchedLook.whiteboardTheme,"dark");
  assert.equal(switchedLook.pageWidth,null);
  const plainLook=await changeAppearance(switchedLook,{icon:null,whiteboardTheme:"system"});
  assert.equal(plainLook.icon,null);
  assert.equal(plainLook.whiteboardTheme,"system");
  console.log("Note icon, whiteboard theme and page width synced, survived reload and reset");
  assert(await page.evaluate(()=>capabilityFixture.preferencesSupported()));
  const getPreferences=()=>page.evaluate(()=>capabilityFixture.preferences());
  const initialPrefs=await getPreferences();
  assert.equal(initialPrefs.scope,'device');
  const promptPreference=async ref=>{
    await page.evaluate(ref=>{
      window.preferenceOutcome=undefined;
      window.preferenceResult=capabilityFixture.requestPreference(ref,{
        setting:'fullWidthLayout',value:!ref.fullWidthLayout,
      }).catch(e=>e.code??e.message).then(value=>window.preferenceOutcome=value);
    },ref);
    await page.waitForFunction(()=>window.preferenceOutcome||document.querySelector('[role=alertdialog]'));
    assert.equal(await page.evaluate(()=>window.preferenceOutcome),undefined);
    const dialog=page.getByRole('alertdialog',{name:fa?'تنظیمات ویرایشگر شما تغییر کند؟':'Change your editor preferences?'});
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(fa?'استفاده از عرض کامل صفحه به‌طور پیش‌فرض':'Use full page width by default');
    await expect(dialog).toContainText(fa?'انتخاب فعلی':'Current choice');
    await expect(dialog).toContainText(fa?'انتخاب جدید':'New choice');
    await expect(dialog).toContainText(ref.scope==='account'?
      (fa?'حساب ویرایشگر':'Editor account'):(fa?'این دستگاه':'this device'));
    await expect(dialog).toContainText(fa?'اولویت دارد':'takes priority');
    assert.equal(await dialog.evaluate(el=>getComputedStyle(el).direction),fa?'rtl':'ltr');
    assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(!mobile)await expect(dialog.locator('.ext-button')).toBeFocused();
    return dialog;
  };
  const cancelPreference=await promptPreference(initialPrefs);
  if(mobile)await cancelPreference.locator('.ext-close').tap();
  else await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>window.preferenceResult),'cancelled');
  assert.deepEqual(await getPreferences(),initialPrefs);
  const allowPreference=async ref=>{
    const dialog=await promptPreference(ref);
    const allow=dialog.getByRole('button',{name:fa?'ذخیرهٔ تنظیم من':'Save my preference',exact:true});
    await allow.evaluate(el=>el.click());
    await expect(dialog).toBeVisible();
    if(mobile)await allow.tap();
    else {await allow.focus();await page.keyboard.press('Enter');}
    const result=await page.evaluate(()=>window.preferenceResult);
    assert.equal(result.fullWidthLayout,!ref.fullWidthLayout,typeof result==='string'?result:undefined);
    assert.notEqual(result.version,ref.version);
    assert.deepEqual(await getPreferences(),result);
    return result;
  };
  const nextPrefs=await allowPreference(initialPrefs);
  assert.equal(await page.evaluate(ref=>capabilityFixture.requestPreference(ref,{setting:'fontSize',value:17}).catch(e=>e.code),initialPrefs),'stale');
  assert.deepEqual(await appearance(fromTemplate),plainLook);
  await page.reload({waitUntil:'domcontentloaded'});
  await ready();
  const afterPrefs=await getPreferences();
  assert.deepEqual(afterPrefs,{...nextPrefs,version:afterPrefs.version});
  assert.equal((await appearance(fromTemplate)).pageWidth,null);
  assert.equal((await allowPreference(afterPrefs)).fullWidthLayout,initialPrefs.fullWidthLayout);
  console.log('Personal editor setting for',initialPrefs.scope,'approved, cancelled, reloaded and restored without changing the note');
  await testOutline(page,expect,mobile);
  await testBacklinks(page,expect,mobile,fa);
  await testFind(page,expect,mobile,fa);




  assert.deepEqual(await page.evaluate(() => capabilityFixture.grants()), Array(20).fill(true));
  assert.deepEqual(await page.evaluate(() => capabilityFixture.features()), Array(12).fill(true));
  assert.deepEqual(
    await page.evaluate(() =>
      Promise.all(
        [
          capabilityFixture.inboxPage(),
          capabilityFixture.inboxUnread(),
          capabilityFixture.inboxRead("target"),
          capabilityFixture.inboxOpen("target"),
          capabilityFixture.mentionNote("test", {memberId:"member",blockId:"block",offset:0,expectedText:""}),
          capabilityFixture.mentionComment("test", {memberId:"member",offset:0,text:""}),
          capabilityFixture.commentEntries("test"),
          capabilityFixture.commentEntry("test","comment"),
          capabilityFixture.showComment("test","comment"),
          capabilityFixture.editComment("test","comment",1,"edit"),
          capabilityFixture.searchPeople(),
          capabilityFixture.lookupMember("test"),
          capabilityFixture.chooseMember(),
          capabilityFixture.history("test"),
          capabilityFixture.preview("test", 1),
          capabilityFixture.compare("test", 1),
          capabilityFixture.restoreRevision("test", 1),
          capabilityFixture.pending(),
          capabilityFixture.inviteMember("a@example.test"),
          capabilityFixture.approveMember("other"),
          capabilityFixture.dismissMember("other"),
          capabilityFixture.removeMember("other"),
          capabilityFixture.memberRole("other", "admin"),
          capabilityFixture.invitation(),
          capabilityFixture.generateInvite(1),
          capabilityFixture.renewInvite(7),
          capabilityFixture.copyInvite(),
          capabilityFixture.revokeInvite(),
          capabilityFixture.access("test"),
          capabilityFixture.grant("test", "other", "reader"),
          capabilityFixture.changeRole("test", "other", "editor"),
          capabilityFixture.removeRole("test", "other"),
          capabilityFixture.links(),
          capabilityFixture.state("test"),
          capabilityFixture.publish("test", "page"),
          capabilityFixture.changeMode("test", "edgeless"),
          capabilityFixture.copyLink("test"),
          capabilityFixture.revoke("test"),
        ].map((call) => call.catch((e) => e.code)),
      ),
    ),
    Array(38).fill("unavailable"),
  );
  assert.equal(
    await page.evaluate(() =>
      capabilityFixture.permissions().catch((e) => e.code),
    ),
    "unavailable",
  );
  const title = "برنامه ۱ \u202e\nWeekend <b>literal</b>";
  const note = await page.evaluate(
    (title) => capabilityFixture.prepare(title),
    title,
  );
  const trash = () => page.evaluate(() => capabilityFixture.trash());
  assert((await trash()).includes(note));
  const dialog = page.getByRole("alertdialog", {
    name: fa
      ? "این یادداشت برای همیشه حذف شود؟"
      : "Permanently delete this note?",
  });
  const approve = dialog.getByRole("button", {
    name: fa ? "حذف همیشگی" : "Delete permanently",
    exact: true,
  });
  async function ask() {
    await page.evaluate((id) => {
      window.reviewResult = capabilityFixture.request(id).catch((e) => e.code);
    }, note);
    await dialog.waitFor();
    await expect(approve).toBeVisible();
    await dialog.evaluate((el) =>
      Promise.all(el.getAnimations().map((animation) => animation.finished)),
    );
  }
  async function result(expected) {
    assert.equal(await page.evaluate(() => window.reviewResult), expected);
    await dialog.waitFor({ state: "detached" });
  }
  await ask();
  const description = await dialog.evaluate(
    (el) =>
      document.getElementById(el.getAttribute("aria-describedby"))?.textContent,
  );
  for (const key of [
    id,
    ws.id,
    note,
    "برنامه ۱",
    "Weekend",
    "<b>literal</b>",
    fa ? "بازگشت‌پذیر نیست" : "cannot undo",
  ]) {
    assert(description?.includes(key), JSON.stringify({ key, description }));
  }
  assert(!description.includes("\u202e"));
  const ids = dialog.locator(".ext-decision-id");
  assert.deepEqual(await ids.allTextContents(), [note, ws.id, id]);
  assert(
    await ids.evaluateAll((els) =>
      els.every(
        (el) =>
          getComputedStyle(el).direction === "ltr" &&
          el.scrollWidth <= el.clientWidth + 1,
      ),
    ),
  );
  assert.equal(await dialog.locator("b").count(), 0);
  assert.equal(
    await dialog.evaluate((el) => getComputedStyle(el).direction),
    fa ? "rtl" : "ltr",
  );
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  assert.equal(
    await approve.evaluate((el) => el === document.activeElement),
    false,
  );
  if (!mobile) await expect(dialog.locator(".ext-button")).toBeFocused();
  // A synthetic click cannot express a decision.
  await approve.evaluate((el) => el.click());
  assert.equal(await dialog.count(), 1);
  if (process.env.ACCESS_SHOTS) {
    await page.screenshot({
      scale: "css",
      path: join(
        process.env.ACCESS_SHOTS,
        (safari ? "webkit" : "chromium") +
          (mobile ? "-mobile" : "-web") +
          (fa ? "-fa" : "-en") +
          ".png",
      ),
    });
  }
  if (!mobile) {
    await page.setViewportSize({ width: 328, height: 398 });
    const details = dialog.getByRole("region");
    await expect(details).toHaveAccessibleName(
      fa ? "این یادداشت برای همیشه حذف شود؟" : "Permanently delete this note?",
    );
    assert(
      await details.evaluate(
        (el) => el.scrollHeight > el.clientHeight && el.tabIndex === 0,
      ),
    );
    await details.focus();
    await page.keyboard.press("End");
    await page.waitForFunction(
      () => document.querySelector(".ext-decision").scrollTop > 0,
    );
    assert(
      await approve.evaluate(
        (el) => el.getBoundingClientRect().bottom <= innerHeight,
      ),
    );
    await page.setViewportSize({ width: 1366, height: 840 });
  }
  if (mobile) await dialog.locator(".ext-button").tap();
  else await page.keyboard.press("Escape");
  await result("cancelled");
  assert((await trash()).includes(note));
  await ask();
  if (mobile) await dialog.locator(".ext-close").tap();
  else await page.keyboard.press("Enter");
  await result("cancelled");
  assert((await trash()).includes(note));
  await ask();
  await page.evaluate((id) => capabilityFixture.restore(id), note);
  if (mobile) await approve.tap();
  else await approve.click();
  await result("stale");
  assert(!(await trash()).includes(note));
  const finalNote = await page.evaluate(() =>
    capabilityFixture.prepare("Second note"),
  );
  // Each page owns a worker. The second page must see the atomic list
  // change even though it never initiated the request.
  const second = await page.context().newPage();
  second.setDefaultTimeout(25000);
  second.on("pageerror", (error) => errors.push(error.message));
  await second.goto(page.url(), { waitUntil: "domcontentloaded" });
  await second.waitForFunction(
    (id) => window.capabilityFixture?.trash().includes(id),
    finalNote,
  );
  await page.bringToFront();
  await page.evaluate((id) => {
    window.reviewResult = capabilityFixture.request(id);
  }, finalNote);
  await dialog.waitFor();
  await expect(dialog).toContainText(finalNote);
  if (mobile) await approve.tap();
  else {
    await approve.focus();
    await page.keyboard.press("Enter");
  }
  await result("deleted");
  await second.waitForFunction(
    (id) => !window.capabilityFixture.trash().includes(id),
    finalNote,
  );
  assert.equal(
    await second.evaluate(() => capabilityFixture.workspace().id),
    ws.id,
  );
  await second.close();
  assert(!(await trash()).includes(finalNote));
  // Simulate a v3 client reopening this same store. Only the test driver
  // knows its name. The separate extension uses the public SDK throughout.
  const downgrade = await page.evaluate(
    (id) =>
      new Promise((resolve) => {
        const req = indexedDB.open("local:workspace:" + id, 3);
        req.onerror = () => resolve(req.error.name);
        req.onupgradeneeded = () => req.transaction.abort();
        req.onsuccess = () => {
          req.result.close();
          resolve("unexpected downgrade");
        };
      }),
    ws.id,
  );
  assert.equal(downgrade, "VersionError");
  await page.reload({ waitUntil: "domcontentloaded" });
  await ready();
  assert.equal(
    await page.evaluate(() => capabilityFixture.workspace().id),
    ws.id,
  );
  assert(!(await trash()).includes(finalNote));
  assert.deepEqual(errors, []);
  console.log(
    "Public SDK, local Trash, safe focus, cancellation, stale review, real approval and reload passed.",
    { mobile, fa, safari },
  );
  }
} catch (error) {
  console.error(
    "Page state",
    await page
      .evaluate(() => [
        location.pathname,
        document.body.innerText.slice(0, 230),
      ])
      .catch(() => []),
  );
  throw error;
} finally {
  await browser.close();
}
