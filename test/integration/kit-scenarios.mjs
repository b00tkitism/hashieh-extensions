// Public kit only. This file also runs unchanged from the packed package.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createTimeline, createWorkspace } from "@hashieh-ext/test-kit";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");

function revision(version = "1.0.0") {
  return {
    manifest: {
      id: "org.example.scenarios",
      name: "Scenarios",
      version,
      sdkVersion: "1.1.0",
      tier: "stable",
      main: "dist/renderer.js",
      platforms: ["web", "mobile", "desktop"],
      capabilities: ["storage", "workspace.write"],
    },
    create: () => ({
      activate: (ctx) => ({
        version: ctx.plugin.version,
        useFeature: ctx.env.supports("shared-text"),
      }),
    }),
  };
}

async function setup(t) {
  const lab = await createWorkspace({ checkout });
  t.after(() => lab.dispose());
  return lab;
}

function scopedRelease() {
  const { manifest } = revision();
  return {
    manifest: {
      ...manifest,
      requiredFeatures: ["scoped-notes", "cross-workspace-notes"],
      capabilities: ["notes.scoped", "notes.read", "workspaces.cross"],
      activation: ["onWorkspace"],
      contributes: {
        commands: [{ id: manifest.id + ".open", title: "Choose notes" }],
      },
    },
    createScoped: () => ({
      activate(ctx) {
        return { scoped: "scopedNotes" in ctx, general: "docs" in ctx };
      },
    }),
  };
}

test("scoped test releases never receive general note handles or a fallback workspace", async (t) => {
  const lab = await setup(t);
  const editor = await lab.editor("A");
  const release = scopedRelease();
  await assert.rejects(
    editor.install({ ...release, create: () => ({}) }),
    /createScoped/,
  );
  await editor.install(release);
  const plugin = editor.plugin(release.manifest.id);
  const ctx = plugin.scopedContext;
  assert.equal(editor.scopedContext, ctx);
  assert.throws(() => plugin.context, /scopedContext/);
  assert.throws(() => editor.context, /scopedContext/);
  assert.throws(() => editor.doc, /scopedContext/);
  assert.throws(() => plugin.reviewNotes({ approve: () => true }), /dom: true/);
  assert.equal(editor.exports.scoped, true);
  assert.equal(editor.exports.general, false);
  assert.equal(ctx.permissions.has("workspaces.cross"), true);
  await assert.rejects(ctx.scopedNotes.requestFromWorkspace(), {
    code: "unavailable",
  });
  editor.permissions.set("workspaces.cross", false);
  assert.equal(ctx.permissions.has("workspaces.cross"), false);
  await assert.rejects(ctx.scopedNotes.requestFromWorkspace(), {
    code: "permission_denied",
  });
  await editor.restart();
  assert(ctx.signal.aborted);
  assert.notEqual(plugin.scopedContext, ctx);
  await editor.install(revision("2.0.0"));
  assert.throws(() => plugin.scopedContext, /notes.scoped/);
  assert.equal(editor.context.plugin.version, "2.0.0");
});

test("scoped note reviews select host candidates, cancel by default and end on revocation", async (t) => {
  const lab = await createWorkspace({
    checkout,
    dom: true,
    docs: {
      doc: { title: "Current", paragraphs: { a: "Only here" } },
      plan: { title: "Plan", paragraphs: { b: "For Thursday" } },
    },
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  const release = scopedRelease();
  await editor.install(release);
  const plugin = editor.plugin(release.manifest.id);
  const { scopedNotes } = plugin.scopedContext;
  const ask = () => scopedNotes.request({ scope: "selected", actions: ["read"] });
  assert.equal(await ask(), null);
  const approval = plugin.reviewNotes({
    selection: ["plan"],
    approve(question) {
      assert.equal(question.workspaceId, "workspace");
      assert.deepEqual(question.notes.map((note) => note.id), ["plan"]);
      return question.scope === "selected";
    },
  });
  const granted = await ask();
  assert.match((await granted.read("plan")).text, /For Thursday/);
  await assert.rejects(granted.read("doc"), { code: "permission_denied" });
  editor.permissions.set("notes.scoped", false);
  assert(granted.signal.aborted);
  await assert.rejects(granted.read("plan"));
  editor.permissions.set("notes.scoped", true);
  approval.dispose();
  assert.equal(await ask(), null);
  await assert.rejects(scopedNotes.requestFromWorkspace(), {
    code: "unavailable",
  });
});

const entries = (editor) => editor.doc.records("first").entries();
const set = (editor, key, value) =>
  editor.doc.transact(() => editor.doc.records("first").set(key, value));

test("different accounts can have the same display name, and an account keeps its data across devices", async (t) => {
  const lab = await setup(t);
  const a = await lab.editor("نورا", { account: "user-1" });
  const b = await lab.editor("نورا", { account: "user-2" });
  const tablet = await lab.editor("tablet", {
    account: "user-1",
    platform: "mobile",
  });
  const local = await lab.editor("user-1");
  const peers = [a, b, tablet, local];
  await Promise.all(peers.map((peer) => peer.install(revision())));
  assert.deepEqual(
    peers.map((peer) => peer.account),
    ["user-1", "user-2", "user-1", "local"],
  );
  a.context.storage.user.set("private", "one");
  b.context.storage.user.set("private", "two");
  const changes = [];
  tablet.context.storage.user.onDidChange((keys) => changes.push(keys));
  await lab.sync({ copies: 3 });
  assert.deepEqual(changes, [["private"]]);
  assert.deepEqual(
    peers.map((peer) => peer.context.storage.user.entries()),
    [{ private: "one" }, { private: "two" }, { private: "one" }, {}],
  );
  // Local display name "user-1" must not impersonate person user-1.
  const sessions = peers.map((peer) =>
    peer.doc.presence.join("first", () => {}),
  );
  await Promise.resolve();
  const visible = a.doc.presence.peers("first");
  const namesake = visible.find((peer) => peer.name === "user-1");
  assert.equal(namesake?.self, false);
  assert.notEqual(namesake?.userId, "user-1");
  assert.equal(visible.find((peer) => peer.name === "tablet")?.self, true);
  assert.equal(visible.find((peer) => peer.userId === "user-2")?.self, false);
  sessions.forEach((session) => session.dispose());
  assert.equal(tablet.context.env.platform, "mobile");
  await tablet.restart();
  assert.equal(tablet.context.storage.user.get("private"), "one");
  const extra = await lab.editor("new", { account: "user-2" });
  await extra.install(revision());
  assert.equal(extra.context.storage.user.get("private"), "two");
});

test("replayed packets merge independent offline fields exactly once, including deletions", async (t) => {
  const lab = await setup(t);
  const a = await lab.editor("A", { account: "one" });
  const b = await lab.editor("B", { account: "two" });
  await Promise.all([a.install(revision()), b.install(revision())]);
  const delivered = [];
  b.doc.watchRecords("first", (event) => {
    if (!event.local) delivered.push(event.keys);
  });
  a.setOnline(false);
  set(a, "offline", "kept");
  set(b, "other", true);
  await lab.sync({ copies: 3 });
  assert.deepEqual(entries(b), { other: true });
  assert.deepEqual(delivered, []);
  a.failDelivery("server", "permission_denied");
  a.setOnline(true);
  await assert.rejects(a.doc.whenSynced(), { code: "permission_denied" });
  await lab.sync({ copies: 3 });
  assert.deepEqual(entries(b), { other: true });
  a.failDelivery("server");
  await lab.sync({ copies: 3 });
  assert.deepEqual(entries(a), { offline: "kept", other: true });
  assert.deepEqual(entries(b), entries(a));
  assert.deepEqual(delivered, [["offline"]]);
  a.doc.transact(() => a.doc.records("first").delete("offline"));
  await lab.sync({ copies: 3 });
  await lab.sync({ copies: 2 });
  assert.deepEqual(entries(b), { other: true });
  assert.deepEqual(delivered, [["offline"], ["offline"]]);
});

test("revoked rights are rechecked on retries and duplicate delivery after sync is harmless", async (t) => {
  const lab = await setup(t);
  const first = await lab.editor("A", { account: "one" });
  const second = await lab.editor("B", { account: "two" });
  await Promise.all([first.install(revision()), second.install(revision())]);
  const clock = createTimeline({ now: 0 });
  t.after(() => clock.dispose());
  const commits = [];
  const save =
    (editor) =>
    ({ key }) => {
      if (entries(editor).operation === key) return;
      set(editor, "operation", key);
      commits.push(editor.account);
    };
  clock.schedule("edit", { at: 5, retryDelays: [5] }, save(first));
  first.setWritable(false);
  const [refused] = await clock.advance(5);
  assert.deepEqual(entries(first), {});
  assert.deepEqual(commits, []);
  first.setReadable(false);
  assert.throws(() => first.doc.blocks(), { code: "permission_denied" });
  first.setReadable(true);
  first.setWritable(true);
  await clock.advance(5);
  await lab.sync({ copies: 2 });
  await clock.duplicate(refused, save(second));
  assert.deepEqual(commits, ["one"]);
  assert.deepEqual(entries(second), { operation: "edit@5" });
});

test("upgrading between attempts uses the current release and rollback keeps records offline", async (t) => {
  const lab = await setup(t);
  const editor = await lab.editor("A", { account: "one" });
  await editor.install(revision());
  const clock = createTimeline({ now: 0 });
  t.after(() => clock.dispose());
  const before = editor.context;
  clock.schedule("commit", { at: 0, retryDelays: [4] }, ({ attempt }) => {
    if (attempt === 1) throw new Error("backend unavailable");
    set(editor, "writer", editor.exports.version);
  });
  await clock.advance();
  await editor.install(revision("2.0.0"));
  assert(before.signal.aborted);
  await clock.advance(4);
  assert.deepEqual(entries(editor), { writer: "2.0.0" });
  editor.setOnline(false);
  await editor.rollback();
  await editor.restart();
  assert.equal(editor.exports.version, "1.0.0");
  assert.deepEqual(entries(editor), { writer: "2.0.0" });
  editor.setOnline(true);
  await assert.rejects(
    editor.install(revision("3.0.0"), { corrupt: true }),
    /integrity/,
  );
  assert.deepEqual(entries(editor), { writer: "2.0.0" });
});

test("platform rejection and per-client feature fallback survive restart without changing another host", async (t) => {
  const lab = await setup(t);
  const unsupported = ["shared-text"];
  const old = await lab.editor("old", { platform: "android", unsupported });
  const current = await lab.editor("current", { platform: "desktop" });
  unsupported.length = 0;
  let loaded = false;
  const web = revision();
  web.manifest.platforms = ["web"];
  web.create = () => {
    loaded = true;
    return {};
  };
  await assert.rejects(
    old.install(web),
    /Unsupported platform|no cached release|no test release/i,
  );
  assert.equal(loaded, false);
  const dependent = revision();
  dependent.manifest.requiredFeatures = ["shared-text"];
  dependent.create = () => {
    loaded = true;
    return {};
  };
  await assert.rejects(old.install(dependent), /shared-text/);
  assert.equal(loaded, false);
  await old.install(revision());
  await current.install(revision());
  assert.equal(old.context.env.platform, "android");
  assert.equal(current.context.env.platform, "desktop");
  assert.equal(old.exports.useFeature, false);
  assert.equal(current.exports.useFeature, true);
  assert.equal(old.context.env.supports("errors"), true);
  assert.equal(old.context.env.supports("absent"), false);
  await old.restart();
  assert.equal(old.context.env.supports("shared-text"), false);
  assert.equal(current.context.env.supports("shared-text"), true);
  assert.deepEqual(old.context.env.compatibility(["shared-text"]), {
    supported: false,
    missing: ["shared-text"],
    recovery: "update-client",
  });
  assert.equal(current.context.env.compatibility(["shared-text"]).supported, true);
  const next = revision("2.0.0");
  next.manifest.requiredFeatures = ["shared-text"];
  await current.install(next);
  await current.restart();
  assert.equal(current.exports.version, "2.0.0");
  assert.equal(old.exports.version, "1.0.0");
});

test("invalid account, platform and packet options reject without creating a peer", async (t) => {
  const lab = await setup(t);
  for (const account of ["", "local", "has:colon", 42]) {
    await assert.rejects(lab.editor("A", { account }), /account/);
  }
  await assert.rejects(lab.editor("A", { platform: "unknown" }), /platform/);
  await assert.rejects(lab.editor("A", { unsupported: "" }), /feature/);
  for (const copies of [0, -1, 1.5, 17]) {
    await assert.rejects(lab.sync({ copies }), /copies/);
  }
});
test("an isolated package runs only in the application-owned worker and survives a restart", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true, worker: "threads" });
  t.after(() => lab.dispose());
  const editor = await lab.editor("Kit");
  const base = revision().manifest;
  const command = base.id + ".count";
  const manifest = {
    ...base,
    main: "dist/program.json",
    tier: "isolated",
    capabilities: ["storage"],
    requiredFeatures: ["isolated-execution"],
    contributes: { commands: [{ id: command, title: "Count" }] },
  };
  const program = {
    version: 1,
    commands: [{
      id: command,
      steps: [
        { op: "read", as: "prior", key: "count", fallback: 0 },
        { op: "add", as: "next", left: { from: "prior" }, right: 1 },
      ],
      result: { from: "next" },
      save: { key: "count", value: { from: "next" } },
    }],
  };
  const release = { manifest, files: { [manifest.main]: JSON.stringify(program) } };
  await assert.rejects(editor.install({ ...release, create: () => ({}) }), /isolated release/i);
  await assert.rejects(editor.install(release, { corrupt: true }));
  await editor.install(release);
  const pkg = editor.plugin(manifest.id);
  assert.equal(pkg.status, "active");
  assert.throws(() => pkg.context, /isolated program/);
  const review = [];
  const run = (accept) =>
    pkg.runIsolated(command, (proposal) => {
      review.push(proposal);
      return accept;
    });
  editor.permissions.set("storage", false);
  await assert.rejects(run(true), { code: "permission_denied" });
  assert.equal(review.length, 0);
  editor.permissions.set("storage", true);
  await run(false);
  await run(true);
  await editor.restart();
  await run(false);
  assert.deepEqual(review[1], review[0]);
  assert.match(review[0].packageDigest, /^sha256:[a-f0-9]{64}$/);
  assert.equal(review[0].id, manifest.id);
  assert.equal(review[0].command, command);
  assert.equal(review[0].output, 1);
  assert.deepEqual(review[2].write, { key: "count", previous: 1, value: 2 });
  const stable = revision();
  stable.manifest.id = "org.example.other";
  await editor.install(stable);
  editor.permissions.set("storage", false);
  assert(editor.plugin(stable.manifest.id).context.permissions.has("storage"));
  await assert.rejects(run(true), { code: "permission_denied" });
  assert.equal(review.length, 3);
});

test("an unsupported kit profile refuses isolated programs without importing code", async (t) => {
  const lab = await setup(t);
  const editor = await lab.editor("No worker");
  const base = revision().manifest;
  const command = base.id + ".platform";
  const manifest = {
    ...base,
    main: "dist/program.json",
    tier: "isolated",
    capabilities: [],
    requiredFeatures: ["isolated-execution"],
    contributes: { commands: [{ id: command, title: "Platform" }] },
  };
  const program = {
    version: 1,
    commands: [{
      id: command, steps: [{ op: "platform", as: "client" }], result: { from: "client" }
    }],
  };
  await assert.rejects(
    editor.install({ manifest, files: { [manifest.main]: JSON.stringify(program) } }),
    /isolated-execution/,
  );
});

test("public structured records keep offline IDs, conditional writes and revocable read grants across restarts", async (t) => {
  const lab=await createWorkspace({checkout,dom:true});
  t.after(()=>lab.dispose());
  const a=await lab.editor("offline");
  const release=revision();
  const schema={type:"sample",version:1,sequence:true,fields:[{key:"code",kind:"text",required:true,unique:true}]};
  await a.install({
    manifest:{...release.manifest,capabilities:["records.read","records.write","records.manage","records.history","records.drafts","records.sync","records.approve","records.jobs","records.notify","records.connections","members.read"]},
    create:()=>({
      configure(host){host.registerRecordType(schema);},
      activate(ctx){return {enabled:ctx.env.supports("structured-records")};}
    })
  });
  assert.equal(a.exports.enabled,true);
  const api=a.context.records;
  const ws=a.context.workspaces.current;
  const id=api.allocateId(),draft={type:"sample",id,values:{code:"نمونه"}};
  assert.deepEqual(api.validate(draft.type,{}),[{field:"code",code:"required"}]);
  assert.deepEqual(await api.prepare(ws,draft.type),{status:"ready",scope:"local",sequence:false});
  const first=await api.create(ws,draft);
  assert.equal(first.status,"ok");
  assert.equal(first.record.id,id);
  assert.equal(first.record.sequence,undefined);
  assert.equal((await api.create(ws,{...draft,id:api.allocateId()})).status,"invalid");
  assert(a.context.env.supports("record-query"));
  assert(a.context.env.supports("record-transactions"));
  assert(a.context.env.supports("record-drafts"));
  assert(a.context.env.supports("record-approvals"));
  assert(a.context.env.supports("record-jobs"));
  assert(a.context.env.supports("record-notifications"));
  assert(a.context.env.supports("record-delivery"));
  await assert.rejects(api.delivery.list(ws,draft.type,"follow"),{code:"unavailable"});
  await assert.rejects(api.delivery.change(ws,{type:draft.type,change:{action:"follow",id,channels:["inbox"],actions:["create"]}}),{code:"unavailable"});
  await assert.rejects(api.jobs.list(ws,draft.type),{code:"unavailable"});
  await assert.rejects(api.approvals.pending(ws,draft.type),{code:"unavailable"});
  assert(a.context.env.supports("record-sync"));
  await assert.rejects(api.drafts.queue(ws,{action:"create",...draft}),{code:"unavailable"});
  await assert.rejects(api.drafts.list(ws),{code:"unavailable"});
  await assert.rejects(api.sync.checkpoint(ws,{type:draft.type,source:"remote"}),{code:"unavailable"});
  assert(a.context.env.supports("record-history"));
  assert(a.context.env.supports("record-subscriptions"));
  await assert.rejects(api.history(ws,draft.type),{code:"unavailable"});
  assert.throws(()=>api.subscribe(ws,draft.type,{},()=>{}),{code:"unavailable"});
  const changes=[];
  const live=api.watchQuery(ws,draft.type,{first:1},change=>{changes.push(change)});
  await new Promise((resolve,reject)=>{
    const start=Date.now();
    function check(){
      if(changes.length)return resolve();
      if(Date.now()-start>5000)return reject(new Error("Local watch did not deliver the page"));
      setTimeout(check,30);
    }
    check();
  });
  assert.deepEqual(changes[0].changed,[id]);
  live.mute(true);assert.equal(live.muted,true);
  live.dispose();assert.equal(await live.closed,"disposed");
  const retryKey=api.allocateRetryKey();
  assert.match(retryKey,/^[a-f0-9]{8}-[a-f0-9]{4}-7/);
  await assert.rejects(api.commit(ws,{retryKey,changes:[{action:"create",...draft}]}),{code:"unavailable"});
  await assert.rejects(api.receipt(ws,{type:draft.type,retryKey}),{code:"unavailable"});
  const page=await api.query(ws,draft.type,{first:1});
  assert.equal(page.items[0].id,id);
  assert.equal(page.total,1);
  assert.deepEqual(page.items[0],first.record);
  assert(a.context.env.supports("record-bulk"));
  const preview=await api.previewBulk(ws,[
    {action:"update",type:draft.type,id,version:first.record.version,values:{code:"after"}},
    {action:"create",type:draft.type,id:api.allocateId(),values:{code:""}},
  ]);
  assert.deepEqual(preview.items.map(item=>item.status),["ready","invalid"]);
  assert.deepEqual((await api.get(ws,draft)).values,draft.values);
  a.permissions.set("records.read",false);
  await assert.rejects(api.get(ws,draft),{code:"permission_denied"});
  await assert.rejects(api.query(ws,draft.type),{code:"permission_denied"});
  a.permissions.set("records.read",true);
  await assert.rejects(preview.apply(),{code:"stale"});
  preview.dispose();
  await assert.rejects(api.update(ws,first.record,{code:"old"}),{code:"stale"});
  await assert.rejects(api.query(ws,draft.type,{snapshot:page.snapshot}),{code:"stale"});
  await a.restart();
  const fresh=a.context;
  const row=await fresh.records.get(fresh.workspaces.current,draft);
  assert.equal(row.id,id);
  assert.deepEqual(row.values,draft.values);
  assert.equal((await fresh.records.update(fresh.workspaces.current,row,{code:"new"})).status,"ok");
});

test("record rules in the kit enforce related rows at commit, including after reload", async (t)=>{
  const lab=await createWorkspace({checkout,dom:true});
  t.after(()=>lab.dispose());
  const a=await lab.editor("related");
  const release=revision();
  const schema={type:"entry",version:1,fields:[
    {key:"state",kind:"choice",options:["a","b"],required:true},
    {key:"related",kind:"reference",targetType:"entry"},
  ], checks:{version:1,rules:[
    {kind:"related",field:"related",targetField:"state",oneOf:["a"]},
    {kind:"transition",field:"state",initial:["a"],edges:[{from:"a",to:"b"}]},
  ]}};
  await a.install({manifest:{...release.manifest,capabilities:["records.read","records.write","records.manage"]},
    create:()=>({
      configure(host){host.registerRecordType(schema);},
      activate(ctx){return {enabled:ctx.env.supports("record-rules")&&ctx.env.supports("record-references")};}
    })
  });
  assert.equal(a.exports.enabled,true);
  const api=a.context.records,ws=a.context.workspaces.current,type="entry";
  await api.prepare(ws,type);
  const parent=await api.create(ws,{type,id:api.allocateId(),values:{state:"a"}});
  const draft={type,id:api.allocateId(),values:{state:"a",related:parent.record.id}};
  await api.update(ws,parent.record,{state:"b"});
  await a.restart();
  assert.deepEqual(await a.context.records.create(a.context.workspaces.current,draft),{
    status:"invalid",issues:[{field:"related",code:"condition"}]
  });
});


test("offline hierarchy and private views retain identities and obey local review across a restart", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  let approve = false;
  const reviewed = [];
  const editor = await lab.editor("views", {
    reviewChange(proposal) {
      reviewed.push(structuredClone(proposal));
      assert.equal(proposal.kind, "record-view");
      assert.equal(proposal.plugin.id, "org.example.scenarios");
      assert.equal("signal" in proposal, false);
      proposal.after.name = "This copy is detached";
      return approve;
    },
  });
  const release = revision();
  const schema = {
    type: "outline",
    version: 1,
    hierarchy: { parent: "up", order: "rank" },
    fields: [
      { key: "label", kind: "text", required: true },
      { key: "up", kind: "reference", targetType: "outline" },
      { key: "rank", kind: "number", required: true },
    ],
  };
  await editor.install({
    manifest: {
      ...release.manifest,
      capabilities: ["records.read", "records.write", "records.manage"],
    },
    create: () => ({
      configure(host) {
        host.registerRecordType(schema);
      },
      activate(ctx) {
        return {
          enabled:
            ctx.env.supports("record-views") &&
            ctx.env.supports("record-hierarchy"),
        };
      },
    }),
  });
  assert.equal(editor.exports.enabled, true);
  const api = editor.context.records;
  const ws = editor.context.workspaces.current;
  const type = schema.type;
  await api.prepare(ws, type);
  const create = async (label, rank, parent) => {
    const id = api.allocateId();
    const result = await api.create(ws, {
      type,
      id,
      values: { label, rank, ...(parent ? { up: parent.id } : {}) },
    });
    assert.equal(result.status, "ok");
    return result.record;
  };
  const root = await create("Root", 1);
  const first = await create("First", 1, root),
    last = await create("Last", 2, root);
  assert.deepEqual(
    (await api.hierarchy.ancestors(ws, last)).items.map((item) => item.id),
    [root.id],
  );
  assert.equal(
    (await api.hierarchy.move(ws, last, { parent: root.id, order: -1 })).status,
    "ok",
  );
  assert.deepEqual(
    (await api.hierarchy.children(ws, type, { parent: root.id })).items.map(
      (item) => item.id,
    ),
    [last.id, first.id],
  );
  assert.deepEqual((await api.update(ws, root, { up: first.id })).issues, [
    { field: "up", code: "cycle" },
  ]);

  const definition = {
    name: "My outline",
    visibility: "private",
    layout: "list",
    columns: ["label"],
    query: {},
    default: true,
  };
  const review = async (accept) => {
    approve = accept;
    return api.views.save(ws, type, { definition });
  };
  assert.equal(await review(false), "cancelled");
  assert.deepEqual(await api.views.list(ws, type), []);
  const approved = await review(true);
  assert.deepEqual(approved.definition, definition);
  assert.deepEqual(reviewed.map(item => item.after), [definition, definition]);
  await editor.restart();
  const fresh = editor.context;
  const view = await fresh.records.views.open(
    fresh.workspaces.current,
    approved.link,
  );
  assert.equal(view.page.total, 3);
  assert.deepEqual(view.view.definition, definition);
  assert(
    view.page.items.every((row) => Object.keys(row.values).join() === "label"),
  );
  assert.deepEqual(
    (
      await fresh.records.hierarchy.children(fresh.workspaces.current, type, {
        parent: root.id,
      })
    ).items.map((item) => item.id),
    [last.id, first.id],
  );
  editor.permissions.set("records.read", false);
  await assert.rejects(
    fresh.records.views.get(fresh.workspaces.current, approved.link),
    { code: "permission_denied" },
  );
  await assert.rejects(
    fresh.records.hierarchy.ancestors(fresh.workspaces.current, last),
    { code: "permission_denied" },
  );
});

test("typed links stay local, review one direction and retain the inverse after restart", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  let approve = false;
  const editor = await lab.editor("typed-links", {
    reviewChange(proposal) {
      assert.equal(proposal.kind, "record-edge");
      assert.equal(proposal.changes.length, 1);
      return approve;
    },
  });
  const type = "outline";
  const schema = {
    type,
    version: 1,
    fields: [{ key: "title", kind: "text", required: true }],
    relationships: [
      {
        key: "cites",
        from: "record",
        fromType: type,
        to: "record",
        toType: type,
        cardinality: "many-to-many",
      },
    ],
  };
  const release = revision();
  await editor.install({
    manifest: {
      ...release.manifest,
      capabilities: [
        "records.read",
        "records.write",
        "records.manage",
        "records.share",
      ],
    },
    create: () => ({
      configure(host) {
        host.registerRecordType(schema);
      },
      activate(ctx) {
        return { enabled: ctx.env.supports("record-relationships") };
      },
    }),
  });
  assert(editor.exports.enabled);
  const api = editor.context.records;
  const ws = editor.context.workspaces.current;
  await api.prepare(ws, type);
  const make = async (title) => {
    const id = api.allocateId();
    const reply = await api.create(ws, { type, id, values: { title } });
    assert.equal(reply.status, "ok");
    return { kind: "record", type, id };
  };
  const draft = {
    type,
    key: "cites",
    from: await make("One"),
    to: await make("Two"),
  };
  const query = { type, key: "cites", side: "to", endpoint: draft.to };
  assert.equal(await api.relationships.link(ws, draft), "cancelled");
  assert.deepEqual(await api.relationships.list(ws, query), []);
  approve = true;
  const saved = await api.relationships.link(ws, draft);
  assert(saved.id);
  await editor.restart();
  const next = editor.context;
  const current = next.workspaces.current;
  assert.deepEqual(await next.records.relationships.list(current, query), [
    saved,
  ]);
  assert.equal(
    await next.records.relationships.unlink(current, saved),
    "removed",
  );
  assert.deepEqual(await next.records.relationships.list(current, query), []);
});

test("external submission controls stay offline in the local test kit and reject protected fields before review", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  t.after(() => lab.dispose());
  let reviews = 0;
  const editor = await lab.editor("external-submissions", {
    reviewChange() {
      reviews++;
      return true;
    },
  });
  const release = revision();
  const type = "inbox";
  await editor.install({
    manifest: {
      ...release.manifest,
      capabilities: [
        "records.read",
        "records.write",
        "records.manage",
        "records.submissions",
      ],
    },
    create: () => ({
      configure(host) {
        host.registerRecordType({
          type,
          version: 1,
          fields: [
            { key: "title", kind: "text", required: true },
            { key: "accepted", kind: "boolean", read: "admin", write: "admin" },
          ],
        });
      },
      activate(ctx) {
        return { enabled: ctx.env.supports("record-submissions") };
      },
    }),
  });
  const { records, workspaces } = editor.context;
  const ws = workspaces.current;
  assert(editor.exports.enabled);
  await records.prepare(ws, type);
  const draft = {
    type,
    fields: ["title"],
    audience: "signed-in",
    expiresAt: Date.now() + 3600000,
    limit: 8,
  };
  await assert.rejects(
    records.submissions.enable(ws, { ...draft, fields: ["title", "accepted"] }),
    { code: "invalid" },
  );
  await assert.rejects(
    records.submissions.enable(ws, { ...draft, audience: "invited" }),
    { code: "invalid" },
  );
  await assert.rejects(records.submissions.list(ws, type), {
    code: "unavailable",
  });
  await assert.rejects(records.submissions.enable(ws, draft), {
    code: "unavailable",
  });
  editor.permissions.set("records.submissions", false);
  await assert.rejects(records.submissions.list(ws, type), {
    code: "permission_denied",
  });
  assert.equal(reviews, 0);
  assert.equal((await records.query(ws, type, {})).total, 0);
});

test("a worker restart, backward clock, missed slots and duplicate input commit once per occurrence under current grants", async (t) => {
  const lab = await createWorkspace({ checkout, dom: true });
  const clock = createTimeline({ now: 0 });
  t.after(() => lab.dispose());
  t.after(() => clock.dispose());
  const editor = await lab.editor("worker");
  const release = revision();
  const type = "effect";
  await editor.install({
    manifest: {
      ...release.manifest,
      capabilities: [
        "records.read",
        "records.write",
        "records.manage",
        "records.jobs",
      ],
    },
    create: () => ({
      configure(host) {
        host.registerRecordType({
          type,
          version: 1,
          fields: [
            { key: "occurrence", kind: "text", required: true, unique: true },
          ],
        });
      },
      activate(ctx) {
        return { enabled: ctx.env.supports("record-jobs") };
      },
    }),
  });
  const original = editor.context;
  assert(editor.exports.enabled);
  await original.records.prepare(original.workspaces.current, type);
  // Only test inputs follow the timeline. Durable schedules require a server.
  const list = () =>
    editor.context.records.jobs.list(editor.context.workspaces.current, type);
  await assert.rejects(list(), { code: "unavailable" });
  const commits = [];
  const failures = [];
  const deliver = async ({ key, signal }) => {
    const { records, workspaces } = editor.context;
    const ws = workspaces.current;
    try {
      const found = await records.query(ws, type, {});
      if (found.items.some((row) => row.values.occurrence === key)) return;
      assert(!signal.aborted);
      const result = await records.create(ws, {
        type,
        id: records.allocateId(),
        values: { occurrence: key },
      });
      assert.equal(result.status, "ok");
    } catch (error) {
      failures.push(error);
      throw error;
    }
    commits.push(key);
    if (key === "daily@5") throw new Error("worker lost before acknowledging");
  };
  const handle = clock.schedule(
    "daily",
    { at: 5, every: 10, missed: "latest", retryDelays: [4] },
    deliver,
  );
  const [first] = await clock.advance(5);
  if (failures.length) throw failures[0];
  assert.deepEqual(commits, ["daily@5"]);
  await editor.restart();
  assert(original.signal.aborted);
  clock.setTime(1);
  assert.deepEqual(await clock.advance(3), []);
  const [retry] = await clock.advance(1);
  assert.deepEqual(
    [retry.key, retry.attempt, retry.elapsed],
    [first.key, 2, 9],
  );
  const duplicate = await clock.duplicate(first);
  assert.equal(duplicate.key, retry.key);
  assert.equal(duplicate.duplicate, true);
  clock.sleep(40);
  assert.deepEqual(
    (await clock.advance()).map((item) => item.key),
    ["daily@45"],
  );
  assert.deepEqual(commits, ["daily@5", "daily@45"]);
  editor.permissions.set("records.write", false);
  editor.permissions.set("records.jobs", false);
  await assert.rejects(list(), { code: "permission_denied" });
  const [blocked] = await clock.advance(10);
  assert.deepEqual(failures.map((error) => error.code), ["permission_denied"]);
  handle.dispose();
  assert(blocked.signal.aborted);
  assert.deepEqual(await clock.advance(50), []);
  await assert.rejects(clock.duplicate(blocked), /cancelled/);
  const { records, workspaces } = editor.context;
  const page = await records.query(workspaces.current, type, {});
  assert.equal(page.total, 2);
  assert.deepEqual(page.items.map((row) => row.values.occurrence).sort(), [
    "daily@45",
    "daily@5",
  ]);
});
