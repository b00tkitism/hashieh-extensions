// The simulators of the kit: each one drives the real host over a simulated
// edge.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createHTTP,
  createWorkspace,
  expectNoLeaks,
} from "@hashieh-ext/test-kit";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const id = "org.example.sim";

const manifest = (extra = {}) => ({
  id,
  name: "Sim",
  version: "1.0.0",
  sdkVersion: "1.0.0",
  tier: "stable",
  main: "dist/renderer.js",
  platforms: ["web"],
  capabilities: ["workspace.write", "storage"],
  ...extra,
});

async function setup(
  t,
  activate,
  { options = {}, manifest: extra, editors = 1 } = {},
) {
  const lab = await createWorkspace({ checkout, ...options });
  t.after(() => lab.dispose());
  const release = {
    manifest: manifest(extra),
    create: () => ({ activate: (ctx) => activate?.(ctx) ?? {} }),
  };
  const all = [];
  for (let i = 0; i < editors; i++) {
    const editor = await lab.editor(i ? "B" : "A");
    await editor.install(release);
    all.push(editor);
  }
  return { lab, a: all[0], b: all[1] };
}

test("a selection, a command from a menu, a dialog answer and a notice", async (t) => {
  const { a } = await setup(
    t,
    (ctx) => {
      ctx.commands.register(`${id}.shout`, async () => {
        const [selected] = ctx.selection.getAll();
        const suffix = await ctx.ui.input("Suffix");
        if (suffix === undefined) return;
        ctx.ui.notify(`${selected?.selected.toUpperCase()}${suffix}`);
      });
    },
    {
      options: { dom: true, paragraphs: { first: "Hello there" } },
      manifest: {
        contributes: {
          commands: [
            {
              id: `${id}.shout`,
              title: "Shout",
              editor: { surfaces: ["more"] },
            },
          ],
        },
      },
    },
  );
  await assert.rejects(
    a.runCommand(`${id}.shout`, "slash"),
    /not offered here: slash/,
  );
  a.select({ id: "first", offset: 0, length: 5 });
  const run = a.runCommand(`${id}.shout`, "more");
  await a.ui.waitFor(() => a.ui.panels().length);
  assert.throws(() => a.ui.click("Nope"), /No "Nope" here\. There is: /);
  a.ui.fill("Suffix", "!");
  a.ui.click("OK");
  await run;
  assert.deepEqual(
    a.ui.notices().map((notice) => notice.text),
    ["HELLO!"],
  );
});

test("a limited, offline and slow service", async (t) => {
  const http = createHTTP();
  let release;
  const slow = new Promise((done) => (release = done));
  const { lab, a } = await setup(
    t,
    (ctx) => ({
      async get(path, options) {
        const response = await ctx.net.fetch(
          `https://api.example.org/${path}`,
          options,
        );
        return [response.status, await response.text()];
      },
    }),
    {
      options: { http },
      manifest: { capabilities: ["net"], hosts: ["api.example.org"] },
    },
  );
  assert.equal(lab.http, http);
  http.respond(/\/limited$/, {
    status: 429,
    headers: { "retry-after": "30" },
    body: "wait",
  });
  http.respond("https://api.example.org/slow", { body: "late", wait: slow });
  http.respond(
    (call) => call.method === "POST",
    async (request) => new Response(`got ${await request.text()}`),
  );
  assert.deepEqual(await a.exports.get("limited"), [429, "wait"]);
  assert.deepEqual(await a.exports.get("limited"), [429, "wait"]);
  assert.deepEqual(await a.exports.get("x", { method: "POST", body: "1" }), [
    200,
    "got 1",
  ]);
  await assert.rejects(
    a.exports.get("slow", { signal: AbortSignal.timeout(50) }),
    {
      name: "TimeoutError",
    },
  );
  const late = a.exports.get("slow");
  release();
  assert.deepEqual(await late, [200, "late"]);
  a.setOnline(false);
  await assert.rejects(a.exports.get("limited"), { code: "offline" });
  assert.equal(lab.http.calls.length, 5);
});

test("search answers, with refused notes left out", async (t) => {
  const { lab, a } = await setup(t, (ctx) => ({ ctx }), {
    options: {
      docs: { doc: {}, other: { paragraphs: { x: "Match" }, readable: false } },
    },
  });
  const { ctx } = a.exports;
  const ws = ctx.workspaces.current;
  await assert.rejects(ctx.search.query(ws, "match"), { code: "unavailable" });
  lab.search.respond([
    { docId: "doc", title: "", score: 2 },
    { docId: "other", title: "", score: 1 },
  ]);
  const states = [];
  ctx.search.onDidChangeIndex(ws, ({ indexing }) => states.push(indexing));
  const page = await ctx.search.query(ws, "match", { limit: 5 });
  assert.deepEqual(
    page.items.map((item) => item.docId),
    ["doc"],
  );
  lab.search.setIndexing(true);
  assert.equal((await ctx.search.query(ws, "match")).indexing, true);
  assert.deepEqual(states, [false, true]);
  assert.deepEqual(lab.search.calls[1].options, { limit: 5 });
});

test("files travel between editors, fail to upload, and can be retried", async (t) => {
  const { lab, a, b } = await setup(t, (ctx) => ({ ctx }), { editors: 2 });
  const blobs = a.exports.ctx.storage.blobs;
  const theirs = b.exports.ctx.storage.blobs;
  const first = await blobs.put(new Blob(["one"], { type: "text/plain" }));
  await lab.sync();
  assert.equal(await (await theirs.get(first)).text(), "one");

  a.storage.fail("upload");
  const second = await blobs.put(new Blob(["two"]));
  const seen = [];
  blobs.watch(second, (state) => seen.push(state));
  await assert.rejects(blobs.retry(second));
  await lab.sync();
  assert.equal(await theirs.get(second), undefined);
  assert.ok(
    seen.some((state) => state.errorMessage),
    JSON.stringify(seen),
  );
  a.storage.recover();
  await blobs.retry(second);
  await lab.sync();
  assert.equal(await (await theirs.get(second)).text(), "two");
  assert.equal(seen.at(-1).confirmed, true, JSON.stringify(seen.at(-1)));
});

test("a full device refuses files and drafts, and eviction recovers", async (t) => {
  const { lab, a } = await setup(t, (ctx) => ({ ctx }), {
    options: { paragraphs: { first: "Kept" } },
  });
  let { storage } = a.exports.ctx;
  const drafts = await storage.local.open("drafts");
  await lab.sync();
  a.storage.setQuota(a.storage.used() + 100);
  await assert.rejects(storage.blobs.put(new Blob(["x".repeat(500)])), {
    code: "quota",
  });
  await assert.rejects(
    drafts.commit([{ key: "big", value: "y".repeat(500) }]),
    {
      code: "quota",
    },
  );
  assert.equal(await drafts.get("big"), undefined);
  a.storage.setQuota(undefined);
  await drafts.commit([{ key: "big", value: "y".repeat(500) }]);

  await a.storage.evict();
  ({ storage } = a.exports.ctx);
  assert.equal(
    await (await storage.local.open("drafts")).get("big"),
    undefined,
  );
  await lab.sync();
  assert.equal(a.doc.block("first").text, "Kept");
});

test("a quota error at the last write of a batch keeps the old value", async (t) => {
  const { a } = await setup(t, (ctx) => ({ ctx }));
  const drafts = await a.exports.ctx.storage.local.open("drafts");
  await drafts.commit([{ key: "draft", value: "first" }]);
  a.storage.fail("write", "quota");
  await assert.rejects(drafts.commit([{ key: "draft", value: "second" }]), {
    code: "quota",
  });
  a.storage.recover();
  assert.equal((await drafts.get("draft")).value, "first");
});

test("a canvas tool gets strokes of a pen and a finger, locks and navigation", async (t) => {
  const events = [];
  let ended = 0;
  const { a } = await setup(
    t,
    (ctx) => {
      ctx.canvas.registerTool({
        id: "ink",
        title: "Ink",
        onPointer({ phase, point, pressure, pointerType, canvas }) {
          events.push([phase, ...point, pressure, pointerType]);
          if (phase !== "up") return;
          canvas.select([]);
        },
        onDeactivate: () => ended++,
      });
      return { ctx };
    },
    { options: { canvas: true } },
  );
  const { ctx } = a.exports;
  const canvas = await ctx.canvas.open();
  canvas.setTool("ink");
  a.canvas.pointer({
    type: "pen",
    pressure: 0.3,
    points: [
      [1, 2],
      [3, 4],
    ],
  });
  a.canvas.pointer({
    type: "touch",
    points: [
      [5, 5],
      [6, 6],
    ],
    end: "cancel",
  });
  assert.deepEqual(events, [
    ["down", 1, 2, 0.3, "pen"],
    ["move", 3, 4, 0.3, "pen"],
    ["up", 3, 4, 0, "pen"],
    ["down", 5, 5, 0.7, "touch"],
    ["move", 6, 6, 0.7, "touch"],
    ["cancel", 6, 6, 0, "touch"],
  ]);

  const doc = await ctx.docs.current();
  let id;
  doc.transact(() => {
    id = canvas.insertElement(doc, {
      kind: "shape",
      shape: "rect",
      bounds: [0, 0, 10, 10],
    });
  });
  a.canvas.lock(id);
  assert.equal(canvas.locked(id), true);
  a.canvas.select(id);
  assert.deepEqual(a.canvas.selected, [id]);
  assert.deepEqual(canvas.selection(), [id]);
  a.undo();
  a.undo();
  assert.deepEqual(canvas.elements("shape"), []);

  a.canvas.navigateAway();
  assert.equal(ended, 1);
  assert.equal(ctx.canvas.current(), undefined);
  assert.throws(() => canvas.elements(), { code: "closed" });
  await a.navigate("doc");
  assert.ok(await ctx.canvas.open());
});

test("a file the user chooses, and a picture of a canvas", async (t) => {
  const { a } = await setup(t, (ctx) => ({ ctx }), {
    options: { canvas: true },
  });
  const { ctx } = a.exports;
  const picked = ctx.files.pick();
  await a.ui.chooseFiles(new File(["mine"], "a.txt"));
  const [file] = await picked;
  assert.equal(await file.text(), "mine");
  const cancelled = ctx.files.pick();
  await a.ui.chooseFiles();
  assert.deepEqual(await cancelled, []);
  const folder = ctx.files.pickDirectory();
  await a.ui.chooseFiles([new File(["1"], "1.txt"), new File(["2"], "2.txt")]);
  const paths = (await folder).map(({ path }) => path);
  assert.deepEqual(paths, ["1.txt", "2.txt"]);

  const canvas = await ctx.canvas.open();
  const doc = await ctx.docs.current();
  const picture = await new OffscreenCanvas(8, 8).convertToBlob();
  const source = await canvas.storeImage(doc, picture);
  assert.equal((await ctx.storage.blobs.get(source)).type, "image/png");
  const overlay = document.createElement("div");
  canvas.mount(overlay);
  assert.ok(overlay.isConnected);
});

test("the internals tier: services, the framework and views of the app", async (t) => {
  const lab = await createWorkspace({ checkout, canvas: true });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  const { Service } = lab.modules["@toeverything/infra"];
  const { BaseTool } = lab.modules["@blocksuite/affine/std/gfx"];
  class Count extends Service {}
  class Stamp extends BaseTool {
    static toolName = "org.example.stamp";
  }
  await editor.install({
    manifest: manifest({
      tier: "internals",
      engines: { affine: "0.27.x" },
      capabilities: [],
    }),
    create: () => ({
      configure({ framework, editor: views }) {
        const { WorkspaceScope } = framework.scopes;
        framework.configure((draft) =>
          draft.scope(WorkspaceScope).service(Count),
        );
        views.registerView(["edgeless"], () => [Stamp]);
      },
      activate: (ctx) => ({ ctx }),
    }),
  });
  const { ctx } = editor.exports;
  assert.ok(ctx.framework.get(Count) instanceof Count);
  const docs = ctx.framework.get(ctx.services.DocsService);
  assert.equal(docs.createDoc({ title: "Made" }).title$.value, "Made");
  await ctx.canvas.open();
  editor.canvas.gfx.tool.setTool(Stamp);
  assert.equal(editor.canvas.gfx.tool.currentToolName$.peek(), Stamp.toolName);
});

test("a leak fails and names its kind", async (t) => {
  const { a } = await setup(t, (ctx) => ({
    open: () => {
      ctx.workspaces.onDidOpen(() => {});
    },
  }));
  await assert.rejects(
    expectNoLeaks(a, () => a.exports.open(), { cycles: 3 }),
    /Not released after 3 more times: event:workspace/,
  );
});
