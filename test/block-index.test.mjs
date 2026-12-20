import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["plugins/block-index/renderer.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const { activate } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);
const block = (id, text, props = {}, flavour = "affine:paragraph") => ({
  id,
  text,
  props,
  flavour,
  children: [],
});

function fixture() {
  const docs = new Map([
    [
      "active",
      [
        block(
          "one",
          "An answer #research #research #پژوهش https://example.com/#fragment",
        ),
      ],
    ],
    [
      "other",
      [
        block("two", "((one)) ((one)) ((file#page)) #research #work/design"),
        block(
          "three",
          "An embed",
          { expression: "one" },
          "ir.abnoos.linked:transclusion",
        ),
        block("four", "Native", { blockId: "one" }),
      ],
    ],
  ]);
  const reads = [];
  let change, dispose, close, open;
  const ctx = {
    log: console,
    workspaces: {
      current: { id: "w", activeDocId: "active" },
      onDidOpen(fn) {
        open = fn;
      },
      onDidClose(fn) {
        close = fn;
      },
    },
    docs: {
      list: () => [...docs.keys()],
      onDidChange(_, fn) {
        change = fn;
        return {
          dispose: () => {
            change = undefined;
          },
        };
      },
      async readBlocks(_, doc, ids) {
        reads.push([doc, ids]);
        return docs.get(doc)?.filter((b) => !ids || ids.includes(b.id));
      },
    },
    search: { query: async () => [{ docId: "other" }] },
    onDispose(fn) {
      dispose = fn;
    },
  };
  const index = activate(ctx);
  return {
    ctx,
    index,
    docs,
    reads,
    dispose,
    open,
    close,
    edit(docId, changed = [], removed = [], added = []) {
      change({ docId, changed, removed, added });
    },
  };
}
test("no startup scan or worker; current-note suggestions and known references use direct reads", async () => {
  const { index, reads } = fixture();
  assert.equal(index.query, undefined);
  assert.deepEqual(reads, []);
  assert.equal((await index.search(""))[0].id, "one");
  assert.equal((await index.get("two", "other")).doc, "other");
  assert.deepEqual(reads, [
    ["active", undefined],
    ["other", ["two"]],
  ]);
  assert.equal((await index.search("((two))"))[0].id, "two");
  assert.equal((await index.search("native"))[0].id, "four");
  assert.equal((await index.search("Native", "four")).length, 0);
});
test("one shared scan, exact tags, annotation and native backlinks, pagination and incremental invalidation", async () => {
  const { index, reads, docs, edit } = fixture();
  const [tags, again] = await Promise.all([index.tags(), index.tags()]);
  assert.deepEqual(tags, again);
  assert.equal(reads.length, 2);
  assert.deepEqual(Object.fromEntries(tags.map((t) => [t.tag, t.blocks])), {
    research: 2,
    پژوهش: 1,
    "work/design": 1,
  });
  assert.deepEqual(
    (await index.backlinks("one")).map((r) => r.id),
    ["two", "three", "four"],
  );
  assert.deepEqual(
    (await index.backlinks("file")).map((r) => r.id),
    ["two"],
  );
  assert.equal((await index.tagged("research", 1, 1))[0].id, "two");
  docs.get("other")[0] = block("two", "Updated #new");
  docs.get("other").splice(1, 1);
  edit("other", ["two"], ["three"]);
  reads.length = 0;
  assert.deepEqual(
    (await index.backlinks("one")).map((r) => r.id),
    ["four"],
  );
  assert.deepEqual(reads, [
    ["other", ["two", "three"]],
    ["other", ["four"]],
  ]);
  assert.equal((await index.tagged("new"))[0].text, "Updated #new");
  docs.delete("other");
  edit("other");
  assert.deepEqual(await index.tagged("new"), []);
  assert.deepEqual(await index.backlinks("one"), []);
});
test("a workspace switch during a snapshot discards old results; disposal revokes reads", async () => {
  const { index, ctx, close, open, dispose } = fixture();
  let finish;
  const wait = new Promise((resolve) => {
    finish = resolve;
  });
  ctx.docs.readBlocks = () => wait;
  const pending = index.tags();
  close();
  ctx.workspaces.current = { id: "next" };
  open(ctx.workspaces.current);
  finish([block("old", "#old")]);
  await assert.rejects(pending, /Workspace changed/);
  ctx.docs.readBlocks = async () => [];
  assert.deepEqual(await index.tags(), []);
  dispose();
  assert.throws(() => index.tags(), /workspace/);
});
