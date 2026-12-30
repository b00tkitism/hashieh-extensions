import { editingContextFixture } from "./editing-contexts.js";
import { blockExtrasFixture } from "./native-block-extras.js";
import { editorInstancesFixture } from "./editor-instances.js";
import { canvasElementsFixture } from "./canvas-elements.js";
import { blockActionsFixture } from "./block-actions.js";
import { attachmentFixture } from "./attachments.js";
import { canvasActionsFixture } from "./canvas-actions.js";
import { pdfFixture } from "./pdf.js";
import { clipboardTransferFixture } from "./clipboard-transfer.js";
import { nativeTransferFixture } from "./native-transfer.js";
import { databaseSettingsFixture } from "./database-settings.js";
import { databaseCellsFixture } from "./database-cells.js";
import { databaseChangesFixture } from "./database-changes.js";
import { databaseActionsFixture } from "./database-actions.js";
import { databaseInteractionFixture } from "./database-interaction.js";
import { databaseDiscoveryFixture } from "./database-discovery.js";
import { workbenchNavigationFixture } from "./workbench-navigation.js";
import { documentHeaderFixture } from "./document-header.js";
import { sidebarTreeFixture } from "./sidebar-tree.js";
import { workbenchLayoutFixture } from "./workbench-layout.js";
import { nativeCommandsFixture } from "./native-commands.js";
import { settingsPagesFixture } from "./settings-pages.js";
import { allDocsFixture } from "./all-docs.js";
import { nativePreviewsFixture } from "./native-previews.js";
import { mobileActionsFixture } from "./mobile-actions.js";
import { contextMenusFixture } from "./context-menus.js";
import { accessibilityFixture } from "./accessibility.js";
import { workspaceLifecycleFixture } from "./workspace-lifecycle.js";
import { syncDiagnosticsFixture } from "./sync-diagnostics.js";
import { workspaceProfileFixture } from "./workspace-profile.js";
import { desktopBackupsFixture } from "./desktop-backups.js";
import { calendarFixture } from "./calendar.js";
import { systemShortcutsFixture } from "./system-shortcuts.js";
import { integrationsFixture } from "./integrations.js";
import { nativeActionsFixture } from "./native-actions.js";
import { directoriesFixture } from "./directories.js";
import { aiConversationsFixture } from "./ai-conversations.js";
import { aiInterfaceFixture } from "./ai-interface.js";
import { anchorsFixture } from "./anchors.js";
import { sharedControlsFixture } from "./shared-controls.js";
import { typedPropertiesFixture } from "./typed-properties.js";
import { aiControlsFixture } from "./ai-controls.js";
import { runtimeDiagnosticsFixture } from "./runtime-diagnostics.js";
import { configureRecords } from "./structured-records.js";
import { structuredRecordsFixture } from "./structured-records.js";
import { recordOfflineFixture } from "./record-offline.js";
import { compatibilityFixture } from "./compatibility.js";
import { accessAuditFixture } from "./access-audit.js";
import { isolatedFixture } from "./isolated.js";
import { recordBulkFixture } from "./record-bulk.js";
import { configureExpressions, recordExpressionsFixture } from "./record-expressions.js";
import { configureReviewFollowup, reviewFollowupFixture } from "./record-review-followup.js";
import { configureScopeFollowup, scopeFollowupFixture } from "./record-scope-followup.js";
import { recordQueryFixture } from "./record-query.js";
import { recordRulesFixture } from "./record-rules.js";
import { recordArchivesFixture } from "./record-archives.js";
import { recordCommitFixture } from "./record-commit.js";
import { storageArchivesFixture } from "./storage-archives.js";
import { recordHistoryFixture } from "./record-history.js";
import { recordViewsFixture } from "./record-views.js";
import { configureRecordMigrations, recordMigrationsFixture } from "./record-migrations.js";
import { configureRecordHierarchy, recordHierarchyFixture } from "./record-hierarchy.js";
import { recordRemoveFixture } from "./record-remove.js";
import { recordSyncFixture } from "./record-sync.js";
import { recordDraftsFixture } from "./record-drafts.js";
import { recordRelationshipsFixture } from "./record-relationships.js";
import { recordApprovalsFixture } from "./record-approvals.js";
import { recordSubmissionsFixture } from "./record-submissions.js";
import { persistentSubmissionsFixture } from "./persistent-submissions.js";
import { recordConnectionsFixture } from "./record-connections.js";
import { recordJobsFixture } from "./record-jobs.js";
import { recordDeliveryFixture } from "./record-delivery.js";
import { editorSuggestionsFixture } from "./editor-suggestions.js";
import { richTableFixture } from "./rich-tables.js";
import type {
  PluginContext,
  ConfigureHost,
  Block,
  InlineChange,
  InlineFormat,
  InlineState,
  NativeEmbed,
  NativeEmbedRef,
  NativeEmbedState,
  GlobalSearchRequest,
  GlobalSearchAction,
  GlobalSearchPage,
  ResultRegistration,
  ContentRegistration,
  SearchPage,
  NoteCatalogPage,
  FolderLink,
  CollectionFilter,
  CollectionPreview,
  CollectionRules,
  PageMatch,
  PageMatchRef,
  PageRange,
  BacklinkPage,
  BacklinkRef,
  OutlineHeading,
  OutlineRef,
  OutlinePage,
  OutlineState,
  EditorPreferences,
  EditorPreferenceChange,
  NoteAppearance,
  NoteAppearancePatch,
  TemplateDefaults,
  TemplateDefaultsPatch,
  PropertyLayout,
  PropertyField,
  PropertyRef,
  PropertyArrangement,
  FavoriteEntry,
  FavoriteTarget,
  FavoritePosition,
  FavoritePage,
  NoteCatalogOptions,
  GrantRole,
  DocumentAccessPage,
  InvitationDays,
  InvitationStatus,
  HistoryComparison,
  PageHistoryList,
  RestoredRevision,
  MemberChoice,
  MemberLookup,
  PeoplePage,
  InboxCursor,
  InboxPage,
  InboxUnread,
  InboxDestination,
  NoteMention,
  NoteMentionUpdate,
  CommentMention,
  MentionResult,
  CommentEntry,
  CommentPage,
  CommentChange,
  CommentText,
  NewComment,
  MembershipRole,
  PendingMembershipPage,
  PublicationMode,
  PublicationState,
  PublicLinkPage,
  WorkspaceAction,
  WorkspaceRole,
} from "@hashieh-ext/api";

// The test driver issues commands. Only this public SDK consumer touches notes.
declare const __RECORD_UPGRADE_FIXTURE__: boolean;
declare const __RECORD_EXPRESSIONS_FIXTURE__: boolean;
declare const __RECORD_SCOPE_FOLLOWUP_FIXTURE__: boolean;
declare const __RECORD_REVIEW_FOLLOWUP_FIXTURE__: boolean;
export function configure(host: ConfigureHost) {
  configureRecords(host);
  configureRecordHierarchy(host);
  if (typeof __RECORD_REVIEW_FOLLOWUP_FIXTURE__ !== "undefined" && __RECORD_REVIEW_FOLLOWUP_FIXTURE__) configureReviewFollowup(host);
  if (typeof __RECORD_SCOPE_FOLLOWUP_FIXTURE__ !== "undefined" && __RECORD_SCOPE_FOLLOWUP_FIXTURE__) configureScopeFollowup(host);
  if(typeof __RECORD_EXPRESSIONS_FIXTURE__!=="undefined"&&__RECORD_EXPRESSIONS_FIXTURE__) configureExpressions(host);
  if(typeof __RECORD_UPGRADE_FIXTURE__!=="undefined"&&__RECORD_UPGRADE_FIXTURE__)configureRecordMigrations(host);
}

export function activate(ctx: PluginContext) {
  function workspace() {
    const current = ctx.workspaces.current;
    if (!current) throw new Error("No workspace");
    return current;
  }
  let provider:ResultRegistration|undefined;
  const queries:string[]=[];
  const selected:string[]=[];
  let stopped=0;
  let revision=1;
  let peer:ResultRegistration|undefined;
  let supplemental:ContentRegistration|undefined;
  let contributions=0;
  let supplementQuery="";
  let holdNext=false;
  let resume:(()=>void)|undefined;
  const fixture = {
    ...richTableFixture(ctx, workspace),
    ...editingContextFixture(ctx, workspace),
    ...blockExtrasFixture(ctx, workspace),
    ...editorInstancesFixture(ctx, workspace),
    ...recordDeliveryFixture(ctx, workspace),
    ...recordJobsFixture(ctx, workspace),
    ...recordConnectionsFixture(ctx, workspace),
    ...recordSubmissionsFixture(ctx, workspace),
    ...persistentSubmissionsFixture(ctx, workspace),
    ...recordApprovalsFixture(ctx, workspace),
    ...recordRelationshipsFixture(ctx, workspace),
    ...recordDraftsFixture(ctx, workspace),
    ...recordSyncFixture(ctx, workspace),
    ...recordRemoveFixture(ctx, workspace),
    ...recordHierarchyFixture(ctx, workspace),
    ...recordMigrationsFixture(ctx, workspace),
    ...recordViewsFixture(ctx, workspace),
    ...recordHistoryFixture(ctx, workspace),
    ...storageArchivesFixture(ctx, workspace),
    ...recordCommitFixture(ctx, workspace),
    ...recordArchivesFixture(ctx, workspace),
    ...recordRulesFixture(ctx, workspace),
    ...recordQueryFixture(ctx, workspace),
    ...(typeof __RECORD_EXPRESSIONS_FIXTURE__!=="undefined"&&__RECORD_EXPRESSIONS_FIXTURE__?recordExpressionsFixture(ctx, workspace):{}),
    ...recordBulkFixture(ctx, workspace),
    ...isolatedFixture(ctx, workspace),
    ...accessAuditFixture(ctx),
    ...compatibilityFixture(ctx, workspace),
    ...structuredRecordsFixture(ctx, workspace),
    ...(typeof __RECORD_REVIEW_FOLLOWUP_FIXTURE__ !== "undefined" && __RECORD_REVIEW_FOLLOWUP_FIXTURE__ ? reviewFollowupFixture(ctx, workspace) : {}),
    ...(typeof __RECORD_SCOPE_FOLLOWUP_FIXTURE__ !== "undefined" && __RECORD_SCOPE_FOLLOWUP_FIXTURE__ ? scopeFollowupFixture(ctx, workspace) : {}),
    ...recordOfflineFixture(ctx, workspace),
    ...runtimeDiagnosticsFixture(ctx),
    ...aiControlsFixture(ctx, workspace),
    ...typedPropertiesFixture(ctx, workspace),
    ...sharedControlsFixture(ctx, workspace),
    ...anchorsFixture(ctx, workspace),
    ...aiInterfaceFixture(ctx, workspace),
    ...aiConversationsFixture(ctx, workspace),
    ...directoriesFixture(ctx, workspace),
    ...nativeActionsFixture(ctx, workspace),
    ...integrationsFixture(ctx, workspace),
    ...systemShortcutsFixture(ctx, workspace),
    ...calendarFixture(ctx, workspace),
    ...desktopBackupsFixture(ctx, workspace),
    ...workspaceProfileFixture(ctx, workspace),
    ...syncDiagnosticsFixture(ctx, workspace),
    ...workspaceLifecycleFixture(ctx, workspace),
    ...accessibilityFixture(ctx, workspace),
    ...contextMenusFixture(ctx, workspace),
    ...mobileActionsFixture(ctx, workspace),
    ...nativePreviewsFixture(ctx, workspace),
    ...allDocsFixture(ctx, workspace),
    ...settingsPagesFixture(ctx, workspace),
    ...nativeCommandsFixture(ctx, workspace),
    ...workbenchLayoutFixture(ctx, workspace),
    ...sidebarTreeFixture(ctx, workspace),
    ...documentHeaderFixture(ctx, workspace),
    ...workbenchNavigationFixture(ctx, workspace),
    ...databaseDiscoveryFixture(ctx, workspace),
    ...databaseInteractionFixture(ctx, workspace),
    ...databaseActionsFixture(ctx, workspace),
    ...databaseChangesFixture(ctx, workspace),
    ...databaseCellsFixture(ctx, workspace),
    ...databaseSettingsFixture(ctx, workspace),
    ...nativeTransferFixture(ctx, workspace),
    ...clipboardTransferFixture(ctx, workspace),
    ...pdfFixture(ctx, workspace),
    ...canvasActionsFixture(ctx, workspace),
    ...attachmentFixture(ctx, workspace),
    ...blockActionsFixture(ctx, workspace),
    ...canvasElementsFixture(ctx, workspace),
    ...editorSuggestionsFixture(ctx, workspace),
    globalSupported:()=>ctx.env.supports("global-search")&&ctx.permissions.has("search.provide"),
    enableResults(docId:string){
    peer?.dispose();
    peer=ctx.search.registerResultProvider({
      id:'peer',label:'Peer results',provide:()=>({items:[]})
    });
    provider?.dispose();
    provider=ctx.search.registerResultProvider({
      id:"reference",label:"نتایج آزمایش",
      filters:[{id:"past",label:"قدیمی"}],
      async provide(request:GlobalSearchRequest):Promise<GlobalSearchPage>{
        queries.push(request.query);
        if(holdNext){
          holdNext=false;
          await new Promise<void>(resolve=>{
            resume=resolve;
            request.signal.addEventListener("abort",()=>resolve(),{once:true});
          });
        }
        if(request.query==="slow"){
          await new Promise<void>(resolve=>request.signal.addEventListener("abort",()=>{stopped++;resolve();},{once:true}));
          return {items:[{id:"late",title:"Old query",version:"0"}]};
        }
        if(request.query!=="آزمایش")return {items:[]};
        const action={id:"choose",label:"انتخاب"};
        if(request.filter==="past")return {items:[{id:"prior",title:"نتیجهٔ قدیمی",actions:[action],version:String(revision)}]};
        if(request.cursor==="2")return {items:[{id:"second",title:"Second record",version:"2"}]};
        return {items:[
          {id:"independent",title:"نتیجهٔ مستقل",preview:"Preview <b>literal</b> & متن",version:String(revision),actions:[action]},
          {id:"authorized",title:"Available reference",version:"2",docIds:[docId],actions:[{id:"open",label:"Open note"}]},
          {id:"denied",title:"Restricted title",preview:"Hidden snippet",version:"2",docIds:[docId,"never-listed"]},
        ],nextCursor:"2"};
      },
      run(choice:GlobalSearchAction) {
        if(choice.workspace!==workspace().id)throw new Error("Wrong workspace");
        if(choice.actionId==="open" && choice.resultId==="authorized")ctx.docs.open(workspace(),docId,{mode:"page"});
        else if(choice.version===String(revision))selected.push(choice.resultId);
        else throw new Error("Expired action");
      }
    });
  },
    refreshPeer:()=>peer?.invalidate(),
    holdNext:()=>{resume=undefined;holdNext=true;},
    held:()=>!!resume,
    resume:()=>resume?.(),
    resultState:()=>({queries,selected,stopped}),
    combinedSupported:()=>ctx.env.supports("combined-search")&&ctx.permissions.has("notes.read"),
    async makeSupplement(){
      const ws=workspace();
      contributions=0;
      supplementQuery="lilactelescope"+crypto.randomUUID().replace(/[^a-f]/g,"");
      const enriched=await ctx.docs.create(ws,{title:"Local text",blocks:[{flavour:"affine:paragraph",text:"A short note"}]});
      supplemental?.dispose();
      supplemental=ctx.search.registerContentProvider({
        id:"test-supplement",version:1,flavours:["affine:paragraph"],
        provide(request){
          if(request.workspace!==ws.id || request.docId!==enriched)return "";
          contributions++;
          return supplementQuery;
        }
      });
      supplemental.invalidate([enriched]);
      const direct=await ctx.docs.create(ws,{title:"Search poem",blocks:[{flavour:"affine:paragraph",text:supplementQuery}]});
      return {enriched,direct};
    },
    contributions:()=>contributions,
    combined:(cursor?:string):Promise<SearchPage>=>ctx.search.query(workspace(),supplementQuery,{prefer:"combined",cursor,limit:1}),
    stopSupplement:()=>supplemental?.dispose(),
    updateResult:()=>++revision,
    refreshResults:()=>provider?.invalidate(),
    stopResults:()=>{peer?.dispose();provider?.dispose();},
    hideResult:(docId:string)=>ctx.docs.trash(workspace(),docId),
    features: () => [
      ctx.env.supports("workspace-roles"),
      ctx.env.supports("permanent-deletion"),
      ctx.env.supports("workspace-policy"),
      ctx.env.supports("public-links"),
      ctx.env.supports("document-grants"),
      ctx.env.supports("invitation-links"),
      ctx.env.supports("membership-admin"),
      ctx.env.supports("page-history"),
      ctx.env.supports("people-picker"),
      ctx.env.supports("comment-details"),
      ctx.env.supports("notification-inbox"),
      ctx.env.supports("native-mentions"),
    ],
    grants: () => [
      ctx.permissions.has("access.read"),
      ctx.permissions.has("docs.delete"),
      ctx.permissions.has("links.read"),
      ctx.permissions.has("links.publish"),
      ctx.permissions.has("links.copy"),
      ctx.permissions.has("grants.read"),
      ctx.permissions.has("grants.manage"),
      ctx.permissions.has("invites.read"),
      ctx.permissions.has("invites.manage"),
      ctx.permissions.has("invites.copy"),
      ctx.permissions.has("membership.read"),
      ctx.permissions.has("membership.invite"),
      ctx.permissions.has("membership.manage"),
      ctx.permissions.has("history.read"),
      ctx.permissions.has("history.restore"),
      ctx.permissions.has("inbox.write"),
      ctx.permissions.has("inbox.read"),
      ctx.permissions.has("mentions.notify"),
      ctx.permissions.has("comments.read"),
      ctx.permissions.has("comments.write"),
    ],
    // Observation can be empty during reconnect. Mutations still require workspace().
    workspace: () => ctx.workspaces.current,
    async newRichParagraph(){
      const ws=workspace();
      const id=await ctx.docs.create(ws,{title:"رنگ‌ها",blocks:[
        {flavour:"affine:paragraph",text:"First 🌱 سپس پایان"},
        {flavour:"affine:list",text:"چای"},
      ]});
      const rows=await ctx.docs.readBlocks(ws,id);
      const paragraph=rows?.find(row=>row.flavour==="affine:paragraph");
      const item=rows?.find(row=>row.flavour==="affine:list");
      if(!paragraph||!item)throw new Error("Missing paragraph or list");
      const other=await ctx.docs.create(ws,{title:"Another page",blocks:[{flavour:"affine:paragraph",text:"Outside the paragraph"}]});
      await ctx.docs.edit(ws,id,doc=>doc.formatText(paragraph.id,0,5,{bold:true}));
      return {id,other,blockId:paragraph.id,list:item.id};
    },
    richSupported:()=>ctx.env.supports("rich-formatting")&&ctx.env.supports("inline-objects"),
    formatInline:(id:string,input:InlineFormat)=>ctx.inline.format(workspace(),id,input),
    inlineSupported:()=>ctx.env.supports("inline-objects"),
    async newInlinePage(){
      const ws=workspace();
      const target=await ctx.docs.create(ws,{title:"سند نمونه",blocks:[{flavour:"affine:paragraph",text:"Target paragraph"}]});
      const other=await ctx.docs.create(ws,{title:"Research source",blocks:[{flavour:"affine:paragraph",text:"Second paragraph"}]});
      const id=await ctx.docs.create(ws,{title:"آزمایش در متن",blocks:[{flavour:"affine:paragraph",text:"First 🌱 سپس پایان"}]});
      const part=(await ctx.docs.readBlocks(ws,id))?.find(row=>row.flavour==="affine:paragraph");
      const link=(await ctx.docs.readBlocks(ws,target))?.find(row=>row.flavour==="affine:paragraph");
      if(!part||!link)throw new Error("Missing inline targets");
      await ctx.docs.edit(ws,id,doc=>doc.formatText(part.id,0,5,{bold:true}));
      return {id,target,other,blockId:part.id,targetBlock:link.id};
    },
    inlineState:(id:string,block:string):Promise<InlineState>=>ctx.inline.get(workspace(),id,block),
    insertInline:(id:string,input:InlineChange)=>ctx.inline.requestInsert(workspace(),id,input),
    updateInline:(id:string,input:InlineChange)=>ctx.inline.requestUpdate(workspace(),id,input),
    embedSupported:()=>ctx.env.supports("native-embeds") && ctx.permissions.has("embeds.external"),
    async newEmbedsPage(){
      const ws=workspace();
      const target=await ctx.docs.create(ws,{title:"برگهٔ مقصد",blocks:[{flavour:"affine:paragraph",text:"A live paragraph"}]});
      const other=await ctx.docs.create(ws,{title:"Second target",blocks:[{flavour:"affine:paragraph",text:"Another live paragraph"}]});
      const id=await ctx.docs.create(ws,{title:"میزبان",blocks:[{flavour:"affine:paragraph",text:"Keep this line"}]});
      const rows=await ctx.docs.readBlocks(ws,id);
      const note=rows?.find(b=>b.flavour==="affine:note");
      if(!note)throw new Error("Missing note");
      return {id,target,other,parent:note.id,before:note.children[0]};
    },
    insertEmbed:(id:string,parent:string,before:string,block:NativeEmbed)=>
      ctx.nativeEmbeds.requestInsert(workspace(),id,{parent,before,block}),
    getEmbed:(id:string,key:string):Promise<NativeEmbedState>=>ctx.nativeEmbeds.get(workspace(),id,key),
    updateEmbed:(id:string,ref:NativeEmbedRef,block:NativeEmbed)=>
      ctx.nativeEmbeds.requestUpdate(workspace(),id,{blockId:ref.blockId,version:ref.version,block}),
    blocksSupported:()=>ctx.env.supports("native-blocks"),
    async newBlocksPage(){
      const ws=workspace();
      const id=await ctx.docs.create(ws,{
        title:"آزمایش بلوک",
        blocks:[
          {flavour:"affine:callout",text:"یادداشت مهم",props:{backgroundColorName:"green",icon:{type:"emoji",unicode:"💡"}},children:[{flavour:"affine:list",text:"Second child"}]},
          {flavour:"affine:latex",props:{latex:"x^2 + y^2"}}
        ]
      });
      const snapshot=await ctx.docs.readBlocks(ws,id);
      const box=snapshot?.find(x=>x.flavour==="affine:callout");
      const math=snapshot?.find(x=>x.flavour==="affine:latex");
      if(!box||!math)throw new Error("Missing native blocks");
      return {id,box,math};
    },
    async updateNativeBlocks({id,box,math}: {id:string;box:Block;math:Block}){
      try{
        const result=await ctx.docs.edit(workspace(),id,doc=>{
          doc.updateBlock(math.id,{latex:"\\frac{3}{4}"},math);
          doc.updateBlock(box.id,{backgroundColorName:"purple",icon:{type:"emoji",unicode:"🌳"}},box);
          doc.setText(box.children[0],"ویرایش شد");
        });
        return result.changed?"saved":"empty";
      } catch(error){return (error as {code?:string}).code;}
    },
    findSupported: () => ctx.env.supports("find-in-page") && ctx.permissions.has("notes.read"),
    async newFindPage() {
      const ws = workspace();
      const id = await ctx.docs.create(ws, {
        title:"آزمایش یافتن",
        blocks: [
          {flavour:"affine:paragraph",props:{type:"h1"},text:"گزارش"},
          {flavour:"affine:paragraph",text:"💡 مثال first مثال"},
          ...Array.from({length:48},(_,i)=>({flavour:"affine:paragraph" as const,text:"Body "+i})),
          {flavour:"affine:list",props:{type:"bulleted"},text:"مثال پایانی"},
          {flavour:"affine:code", text:"row\n".repeat(88)+"needle88\n"+"row\n".repeat(45)},
          {flavour:"affine:code",props:{language:"html"},text:"<strong>preview99</strong>"}
        ]
      });
      return id;
    },
    find: (id:string,query:string,signal?:AbortSignal):Promise<PageMatch|null> =>
      ctx.find.start(workspace(),id,query,{signal}),
    nextMatch: (id:string,ref:PageMatchRef):Promise<PageMatch> => ctx.find.next(workspace(),id,ref),
    previousMatch: (id:string,ref:PageMatchRef):Promise<PageMatch> => ctx.find.previous(workspace(),id,ref),
    highlight: (id:string,range:PageRange) => ctx.find.highlight(workspace(),id,range),
    requestReplace: (id:string,ref:PageMatchRef,text:string,signal?:AbortSignal):Promise<"saved"|"cancelled"> =>
      ctx.find.requestReplace(workspace(),id,ref,text,{signal}),
    openNativeFind: (id:string,term:string) => ctx.find.showNative(workspace(),id,term),
    selection: () => ctx.selection.get(),
    backlinksSupported: () =>
      ctx.env.supports("note-backlinks") && ctx.permissions.has("notes.read"),
    async newBacklinks() {
      const ws = workspace();
      const target = await ctx.docs.create(ws, { title:"Lookup مقصد پیوند" });
      const link = { flavour:"affine:embed-linked-doc" as const, props:{pageId:target} };
      const one = await ctx.docs.create(ws, { title:"یادداشت نخست", blocks: [
        {flavour:"affine:paragraph",props:{type:"h1"},text:"پیوندها"},
        link,link
      ] });
      const two = await ctx.docs.create(ws, { title:"Another source", blocks: [link] });
      return {one,two,target};
    },
    goToNote: (id:string) => ctx.docs.open(workspace(),id,{mode:"page"}),
    async canvasSource(target:string) {
      const ws=workspace();
      const id=await ctx.docs.create(ws,{title:"On a whiteboard"});
      let card="";
      let note="";
      await ctx.docs.edit(ws,id,doc=>{
        note=doc.canvas.insertElement(doc,{kind:"note",bounds:[2520,1680,480,500],text:"Read this"});
        card=doc.insertBlock(note,{flavour:"affine:embed-linked-doc",props:{pageId:target}});
      });
      return {id,note,card};
    },
    canvasCenter: () => ctx.canvas.current()?.viewport().center,
    panAway: () => ctx.canvas.current()?.setViewport([-5200,-2600],1),
    async openDatabaseSource() {
      const ws = workspace();
      const id = await ctx.docs.create(ws, {
        title:"Schedule notes",
        blocks:[{flavour:"affine:database",props:{title:"برنامه",columns:[
          {id:"details",name:"Details",type:"rich-text"}
        ],rows:[{title:"Details",details:""}]}}]
      });
      const doc = await ctx.docs.get(ws,id,{requireContent:true});
      try{
        const db=doc.blocks().find(b=>b.flavour==="affine:database");
        if(!db)throw new Error("Missing database");
        ctx.docs.open(ws,id);
        return {id,databaseId:db.id};
      }finally{doc.dispose();}
    },
    backlinks: (id:string, after?:string, limit=2): Promise<BacklinkPage> =>
      ctx.backlinks.page(workspace(), id, { after,limit }),
    showBacklinks: (id:string,signal?:AbortSignal):Promise<"opened"|"cancelled"> =>
      ctx.backlinks.show(workspace(),id,{signal}),
    followBacklink: (id:string,ref:BacklinkRef):Promise<void> =>
      ctx.backlinks.open(workspace(),id,ref),
    removeCard: (ref:BacklinkRef) => ctx.docs.edit(workspace(),ref.docId,doc=>doc.deleteBlock(ref.blockId)),
    trashSource: (id:string) => ctx.docs.trash(workspace(),id),
    outlineSupported: () =>
      ctx.env.supports("document-outline") && ctx.permissions.has("notes.read"),
    createOutline: () => {
      const blank = (index: number) => ({
        flavour: "affine:paragraph" as const, text: "متن " + index,
      });
      const lines = Array.from({ length: 28 }, (_, i) => blank(i));
      return ctx.docs.create(workspace(), {
        mode: "page", title: "فهرست بخش‌ها",
        blocks: [
          { flavour: "affine:paragraph", props:{type:"h1"}, text:"شروع" },
          ...lines,
          { flavour: "affine:paragraph", props:{type:"h2"}, text:"List of ideas" },
          ...lines,
          { flavour: "affine:paragraph", props:{type:"h3"}, text:"جزئیات" },
          ...lines,
          { flavour: "affine:list", props:{type:"toggle"}, text:"نمونه‌ها", children:[
            { flavour: "affine:paragraph", props:{type:"h4"}, text:"مثال" }
          ]},
          ...lines,
          { flavour: "affine:paragraph", props:{type:"h1"}, text:"پایان" },
          ...lines,
        ],
      });
    },
    outlinePage: (id:string, after?:OutlineRef, limit = 3): Promise<OutlinePage> =>
      ctx.outline.page(workspace(), id, { after, limit }),
    currentHeading: (id:string): Promise<OutlineHeading|null> =>
      ctx.outline.current(workspace(),id),
    revealHeading: (id:string,ref:OutlineRef,signal?:AbortSignal):Promise<void> =>
      ctx.outline.reveal(workspace(),id,ref,{signal}),
    outlineChanges: [] as OutlineState[],
    stopOutline() {},
    watchOutline(id:string) {
      fixture.stopOutline();
      const subscription=ctx.outline.watchCurrent(workspace(),id,state=>fixture.outlineChanges.push(state));
      fixture.stopOutline=()=>subscription.dispose();
      ctx.subscriptions.push(subscription);
    },
    preferencesSupported: () =>
      ctx.env.supports("editor-preferences") && ctx.permissions.has("appearance.read") && ctx.permissions.has("appearance.manage"),
    preferences: (signal?: AbortSignal): Promise<EditorPreferences> =>
      ctx.appearance.preferences(workspace(), { signal }),
    requestPreference: (ref: EditorPreferences, change: EditorPreferenceChange, signal?: AbortSignal): Promise<EditorPreferences | "cancelled"> =>
      ctx.appearance.requestPreference(workspace(), ref, change, { signal }),
    noteAppearanceSupported: () =>
      ctx.env.supports("note-appearance") && ctx.permissions.has("notes.read") && ctx.permissions.has("workspace.write"),
    noteIcons:()=>ctx.appearance.icons(),
    noteAppearance:(id:string,signal?:AbortSignal):Promise<NoteAppearance>=>ctx.appearance.get(workspace(),id,{signal}),
    changeNoteAppearance:(state:NoteAppearance,changes:NoteAppearancePatch,signal?:AbortSignal):Promise<NoteAppearance> =>
      ctx.appearance.update(workspace(),state,changes,{signal}),
    defaultsSupported: () =>
      ctx.env.supports("template-defaults") && ctx.permissions.has("templates.read") &&
      ctx.permissions.has("templates.manage") && ctx.permissions.has("notes.read"),
    defaults:(signal?:AbortSignal):Promise<TemplateDefaults> =>ctx.templates.defaults(workspace(),{signal}),
    requestDefaults:(ref:TemplateDefaults,patch:TemplateDefaultsPatch,signal?:AbortSignal):Promise<TemplateDefaults|"cancelled"> =>
      ctx.templates.requestDefaults(workspace(),ref,patch,{signal}),
    ensureJournal:(date:string)=>ctx.journals.ensure(workspace(),date),
    templatesSupported: () =>
      ctx.env.supports("template-application") && ctx.permissions.has("notes.read") && ctx.permissions.has("workspace.write"),
    async makeTemplate(tag: string) {
      const ws=workspace();
      const id=await ctx.docs.create(ws,{
        title:"برنامه هفتگی",template:true,tags:[tag],favorite:true,mode:"edgeless",
        blocks:[{flavour:"affine:paragraph",text:"چک‌لیست هفته"}],
      });
      await ctx.docs.edit(ws,id,doc=>{
        const block=doc.blocks().find(b=>b.text==="چک‌لیست هفته");
        if(!block) throw new Error("Missing template paragraph");
        doc.records(block.id).set("plan",{week:1});
      });
      return id;
    },
    applyTemplate:(id:string,signal?:AbortSignal):Promise<string>=>ctx.templates.apply(workspace(),id,{signal}),
    async templateState(id:string){
      const ws=workspace();
      const doc=await ctx.docs.get(ws,id,{requireContent:true});
      try{
        const block=doc.blocks().find(b=>b.text==="چک‌لیست هفته");
        if(!block)throw new Error("Missing copied paragraph");
        const {title,template,tags,favorite,mode}=ctx.docs.meta(ws,[id])[0];
        return {block:block.id,plan:doc.records(block.id).get("plan"),title,template,tags,favorite,mode};
      }finally{doc.dispose();}
    },
    rulesSupported: () =>
      ctx.env.supports("collection-rules") && ctx.permissions.has("notes.read"),
    rules: (id: string): Promise<CollectionRules> => ctx.collections.rules(workspace(), id),
    previewCollection: (id: string, filters: CollectionFilter[], after?: string, limit?: number): Promise<CollectionPreview> =>
      ctx.collections.preview(workspace(), id, filters, { after, limit }),
    updateRules: (ref: CollectionRules, filters: CollectionFilter[]): Promise<CollectionRules> =>
      ctx.collections.updateRules(workspace(), ref, filters),
    async prepareRules(id: string, tag: string, manual: string, item: string) {
      const ws = workspace();
      await ctx.collections.addDoc(ws, id, manual);
      await ctx.docs.updateMeta(ws, item, { tags: { add: [tag] } });
    },
    collectionDocs: (id: string) => ctx.collections.docs(workspace(), id),
    layoutSupported: () =>
      ctx.env.supports("property-layout") && ctx.permissions.has("notes.read"),
    layout: (after?: PropertyRef, limit?: number): Promise<PropertyLayout> =>
      ctx.properties.layout(workspace(), { after, limit }),
    addRating: () => ctx.properties.create(workspace(), { name: "امتیاز", type: "number", key: "rating" }),
    arrange: (field: PropertyRef, patch: PropertyArrangement): Promise<PropertyField> =>
      ctx.properties.arrange(workspace(), field, patch),
    favoritesSupported: () =>
      ctx.env.supports("ordered-favorites") && ctx.permissions.has("notes.read") && ctx.permissions.has("favorites.write"),
    favorites: (after?: FavoriteEntry, limit?: number): Promise<FavoritePage> =>
      ctx.favorites.page(workspace(), { after, limit }),
    addFavorite: (item: FavoriteTarget, options?: FavoritePosition) =>
      ctx.favorites.add(workspace(), item, options),
    moveFavorite: (item: FavoriteEntry, options: FavoritePosition) =>
      ctx.favorites.move(workspace(), item, options),
    removeFavorite: (item: FavoriteEntry) =>
      ctx.favorites.remove(workspace(), item),
    async createFolderLinks() {
      if (!ctx.env.supports("folder-links") || !ctx.permissions.has("workspace.write")) {
        throw new Error("Missing folder link support");
      }
      const ws = workspace();
      const folder = await ctx.folders.create(ws, { name: "Teams گروه‌ها" });
      const tag = await ctx.tags.create(ws, { name: "بررسی" });
      const collection = await ctx.collections.create(ws, { name: "Reading" });
      const last = await ctx.folders.addLink(ws, folder, { kind: "collection", targetId: collection });
      const first = await ctx.folders.addLink(ws, folder, { kind: "tag", targetId: tag }, { before: last });
      return { folder, tag, collection, first, last };
    },
    async folderEntries(id: string) {
      return (await ctx.folders.tree(workspace())).find(row => row.id === id)?.entries;
    },
    removeLink: (folder: string, link: FolderLink) =>
      ctx.folders.removeLink(workspace(), folder, link),
    async linkedTargets(tag: string, collection: string) {
      const ws = workspace();
      const tags = await ctx.tags.list(ws);
      const collections = await ctx.collections.list(ws);
      return [tags.find(t => t.id === tag)?.name, collections.find(c => c.id === collection)?.name];
    },
    catalogSupported: () =>
      ctx.env.supports("document-catalog") && ctx.permissions.has("notes.read"),
    async containsNotes(ids: string[]) {
      const ws=workspace();
      const missing=new Set(ids);
      let after:string|undefined;
      do {
        const page=await ctx.docs.catalog(ws,{limit:100,waitMs:8000,after});
        if(page.status!=="ready")return false;
        for(const row of page.items)missing.delete(row.id);
        after=page.nextAfter;
      }while(missing.size&&after);
      return missing.size===0;
    },
    catalog: (options?: NoteCatalogOptions): Promise<NoteCatalogPage> =>
      ctx.docs.catalog(workspace(), options),
    async permissions() {
      const current = await ctx.access.workspace(workspace());
      const role: WorkspaceRole = current.role;
      const allowed: WorkspaceAction[] = current.allowed;
      return { role, allowed };
    },
    policy: () => ctx.access.policy(workspace()),
    openPolicy: () => ctx.access.openPolicySettings(workspace()),
    policyChanges: 0,
    watchPolicy() {
      ctx.subscriptions.push(
        ctx.access.onDidChangePolicy(
          workspace(),
          () => fixture.policyChanges++,
        ),
      );
    },
    searchPeople: (query = "", after?: string, limit = 2): Promise<PeoplePage> =>
      ctx.people.search(workspace(), { query, after, limit }),
    lookupMember: (id: string): Promise<MemberLookup> =>
      ctx.people.resolve(workspace(), id),
    chooseMember: (signal?: AbortSignal): Promise<MemberChoice> =>
      ctx.people.pick(workspace(), { signal }),
    members: (offset = 0, limit = 2) =>
      ctx.access.members(workspace(), { offset, limit }),
    watch() {
      const listener = ctx.access.onDidChangeRoles(
        workspace(),
        () => fixture.changes++,
      );
      ctx.subscriptions.push(listener);
    },
    changes: 0,
    create: (title: string) => ctx.docs.create(workspace(), { title }),
    state: (id: string): Promise<PublicationState> =>
      ctx.publicLinks.get(workspace(), id),
    links: (after?: string, limit = 1): Promise<PublicLinkPage> =>
      ctx.publicLinks.list(workspace(), { after, limit }),
    publish: (id: string, mode: PublicationMode) =>
      ctx.publicLinks.requestPublish(workspace(), id, mode),
    changeMode: (id: string, mode: PublicationMode) =>
      ctx.publicLinks.requestChangeMode(workspace(), id, mode),
    copyLink: (id: string) => ctx.publicLinks.requestCopy(workspace(), id),
    revoke: (id: string) => ctx.publicLinks.requestRevoke(workspace(), id),
    invitation: (): Promise<InvitationStatus> =>
      ctx.invitationLinks.get(workspace()),
    generateInvite: (days: InvitationDays) =>
      ctx.invitationLinks.requestGenerate(workspace(), days),
    renewInvite: (days: InvitationDays) =>
      ctx.invitationLinks.requestRenew(workspace(), days),
    copyInvite: () => ctx.invitationLinks.requestCopy(workspace()),
    revokeInvite: () => ctx.invitationLinks.requestRevoke(workspace()),
    commentEntries: (doc: string, threadId?: string, after?: string, limit = 1): Promise<CommentPage> =>
      ctx.comments.page(workspace(), doc, {threadId, after, limit}),
    commentEntry: (doc: string, id: string): Promise<CommentEntry> =>
      ctx.comments.get(workspace(), doc, id),
    showComment: (doc: string, id: string) => ctx.comments.open(workspace(), doc, id),
    editComment: (doc: string, id: string, updatedAt: number, content: CommentText) =>
      ctx.comments.edit(workspace(), doc, id, updatedAt, content),
    postComment: (doc: string, content: NewComment) =>
      ctx.comments.create(workspace(), doc, content),
    answerComment: (doc: string, id: string, content: CommentText) =>
      ctx.comments.reply(workspace(), doc, id, content),
    resolveComment: (doc: string, id: string, resolved: boolean) =>
      ctx.comments.resolve(workspace(), doc, id, resolved),
    removeComment: (doc: string, id: string) =>
      ctx.comments.remove(workspace(), doc, id),
    async mentionAt(id: string, block: string, offset: number, waitForMember?: string) {
      const doc = await ctx.docs.get(workspace(), id, { requireContent: true });
      const read = () => {
        let start = 0;
        for (const part of doc.textRuns(block)) {
          if (typeof part.insert !== "string") return;
          if (start === offset && part.insert === " ") return part.attributes?.mention;
          start += part.insert.length;
        }
      };
      try {
        if (!waitForMember) return read();
        // The server acknowledges the change before this device receives
        // it. Keep one handle and watch the local copy until the mark arrives.
        let timer: ReturnType<typeof setTimeout> | undefined;
        let watch: { dispose(): void } | undefined;
        try {
          return await new Promise<ReturnType<typeof read>>((resolve, reject) => {
            const check = () => {
              try {
                const mark = read();
                if (mark && typeof mark === "object" && !Array.isArray(mark) &&
                    mark.member === waitForMember && typeof mark.notification === "string")
                  resolve(mark);
              } catch (error) {
                reject(error);
              }
            };
            timer = setTimeout(() => reject(new Error("Mention did not sync")), 60000);
            watch = doc.onDidChange(check);
            check();
          });
        } finally {
          clearTimeout(timer);
          watch?.dispose();
        }
      } finally {
        doc.dispose();
      }
    },
    async mentionBlock(id: string) {
      const doc = await ctx.docs.get(workspace(), id, { requireContent: true });
      try {
        const part = doc.blocks().find(block => block.flavour === "affine:paragraph");
        if (!part) throw new Error("Missing test paragraph");
        return {blockId:part.id,expectedText:part.text};
      } finally {doc.dispose();}
    },
    inboxPage: (options?: {after?:InboxCursor;limit?:number;unreadOnly?:boolean;signal?:AbortSignal}):Promise<InboxPage> =>
      ctx.inbox.page(workspace(),options),
    inboxUnread: (signal?:AbortSignal) => ctx.inbox.unread(workspace(),{signal}),
    inboxOpen: (id:string,signal?:AbortSignal):Promise<InboxDestination> =>
      ctx.inbox.open(workspace(),id,{signal}),
    inboxRead: (id:string,signal?:AbortSignal) => ctx.inbox.markRead(workspace(),id,{signal}),
    inboxChanges: [] as InboxUnread[],
    stopInbox() {},
    watchInbox() {
      fixture.stopInbox();
      const ws = workspace();
      const account = ctx.user.current()?.id;
      if (!account) throw new Error("An inbox needs an account");
      const subscribe = () =>
        ctx.inbox.watchUnread(workspace(), state => fixture.inboxChanges.push(state));
      let subscription = subscribe();
      // Rechecking the workspace policy may close and then reopen this view.
      const close = ctx.workspaces.onDidClose(({ id }) => {
        if (id === ws.id) {
          subscription.dispose();
          fixture.inboxChanges.length = 0;
        }
      });
      const open = ctx.workspaces.onDidOpen(({ id }) => {
        if (id !== ws.id || account !== ctx.user.current()?.id ||
            !ctx.permissions.has("inbox.read")) {
          fixture.stopInbox();
          return;
        }
        subscription.dispose();
        subscription = subscribe();
      });
      fixture.stopInbox = () => {
        close.dispose();
        open.dispose();
        subscription.dispose();
      };
      ctx.subscriptions.push({ dispose: fixture.stopInbox });
    },
    mentionNote: (doc: string, input: NoteMention, signal?: AbortSignal): Promise<MentionResult> =>
      ctx.mentions.requestInsert(workspace(), doc, input, { signal }),
    updateMention: (doc: string,input: NoteMentionUpdate, signal?:AbortSignal):Promise<MentionResult>=>{
      if(!ctx.env.supports("mention-update"))throw new Error("Missing mention updates");
      return ctx.mentions.requestUpdate(workspace(),doc,input,{signal});
    },
    mentionComment: (doc: string, input: CommentMention, signal?: AbortSignal): Promise<MentionResult> =>
      ctx.mentions.requestComment(workspace(), doc, input, { signal }),
    commentEvents: [] as CommentChange[],
    commentReady: false,
    commentErrors: [] as string[],
    stopComments() {},
    watchComments(doc: string) {
      fixture.stopComments();
      const subscription = ctx.comments.watch(workspace(), doc, (_, events) => {
        fixture.commentEvents.push(...events);
        fixture.commentReady = true;
      }, error => fixture.commentErrors.push(error.code));
      ctx.subscriptions.push(subscription);
      fixture.stopComments = () => subscription.dispose();
    },
    async commentTargets(id: string) {
      let shape = "";
      await ctx.docs.edit(workspace(), id, doc => {
        shape=doc.canvas.insertElement(doc,{
          kind:"shape", shape:"rect",bounds:[550,40,200,100],text:"Sample",
        });
      });
      const doc = await ctx.docs.get(workspace(), id, { requireContent: true });
      try {
        return {
          paragraph: doc.blocks().find(b=>b.flavour==="affine:paragraph")?.id,
          canvas: doc.blocks().find(b=>b.flavour==="affine:surface")?.id,
          shape,
        };
      } finally {doc.dispose();}
    },
    newHistoryNote: (title: string, text: string) =>
      ctx.docs.create(workspace(), {
        title,
        blocks: [{ flavour: "affine:paragraph", text }],
      }),
    async editHistoryNote(id: string, title: string, text: string) {
      const ws = workspace();
      await ctx.docs.updateMeta(ws, id, { title });
      await ctx.docs.edit(ws, id, (doc) => {
        const part = doc.blocks().find((b) => b.flavour === "affine:paragraph");
        if (!part) throw new Error("Missing test paragraph");
        doc.setText(part.id, text);
      });
    },
    async readHistoryNote(id: string) {
      const doc = await ctx.docs.get(workspace(), id, { requireContent: true });
      try {
        return doc.blocks().map(({ flavour, text }) => ({ flavour, text }));
      } finally {
        doc.dispose();
      }
    },
    history: (id: string, before?: number, limit = 20): Promise<PageHistoryList> =>
      ctx.history.list(workspace(), id, { before, limit }),
    preview: (id: string, timestamp: number, signal?: AbortSignal) =>
      ctx.history.open(workspace(), id, timestamp, { signal }),
    compare: (
      id: string,
      timestamp: number,
      after?: string,
      limit = 20,
    ): Promise<HistoryComparison> =>
      ctx.history.compare(workspace(), id, timestamp, { after, limit }),
    restoreRevision: (
      id: string,
      timestamp: number,
    ): Promise<"cancelled" | RestoredRevision> =>
      ctx.history.requestRestore(workspace(), id, timestamp),
    pending: (after?: string, limit = 2): Promise<PendingMembershipPage> =>
      ctx.membership.listPending(workspace(), { after, limit }),
    inviteMember: (email: string) =>
      ctx.membership.requestInvite(workspace(), email),
    approveMember: (user: string) =>
      ctx.membership.requestApprove(workspace(), user),
    dismissMember: (user: string) =>
      ctx.membership.requestDismiss(workspace(), user),
    removeMember: (user: string) =>
      ctx.membership.requestRemove(workspace(), user),
    memberRole: (user: string, role: MembershipRole) =>
      ctx.membership.requestChangeRole(workspace(), user, role),
    access: (
      id: string,
      after?: string,
      limit = 25,
    ): Promise<DocumentAccessPage> =>
      ctx.documentAccess.list(workspace(), id, { after, limit }),
    grantChanges: 0,
    watchGrants(id: string) {
      ctx.subscriptions.push(
        ctx.documentAccess.onDidChange(
          workspace(),
          id,
          () => fixture.grantChanges++,
        ),
      );
    },
    grant: (id: string, user: string, role: GrantRole) =>
      ctx.documentAccess.requestGrant(workspace(), id, user, role),
    changeRole: (id: string, user: string, role: GrantRole) =>
      ctx.documentAccess.requestChangeRole(workspace(), id, user, role),
    removeRole: (id: string, user: string) =>
      ctx.documentAccess.requestRevoke(workspace(), id, user),
    async prepare(title: string) {
      const ws = workspace();
      const id = await ctx.docs.create(ws, { title });
      await ctx.docs.trash(ws, id);
      return id;
    },
    trash: () => ctx.docs.list(workspace(), { trashed: true }),
    async request(id: string) {
      const result: "deleted" | "cancelled" =
        await ctx.docs.requestPermanentDeletion(workspace(), id);
      return result;
    },
    restore: (id: string) => ctx.docs.restore(workspace(), id),
  };
  Object.assign(globalThis, { capabilityFixture: fixture });
}
