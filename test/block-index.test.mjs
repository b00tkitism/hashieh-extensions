import assert from "node:assert/strict";
import { diagnostics, scan, tasks } from "./scan-fixture.mjs";
import { test } from "node:test";
import { build } from "esbuild";
import { links } from "./links.mjs";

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

function fixture(prepare) {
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
    env: { supports: () => false },
    ai: { registerTool: () => ({ dispose() {} }) },
    log: console,
    diagnostics,
    tasks,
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
      ...links,
      scan,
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
    search: { query: async () => ({ items: [{ docId: "other" }] }) },
    onDispose(fn) {
      dispose = fn;
    },
  };
  prepare?.({ ctx, docs });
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
  const { index, reads, ctx } = fixture();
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
  ctx.workspaces.current.activeDocId = "other";
  assert.equal((await index.search("Native", "four")).length, 0);
});

test("pasted workspace links resolve only in the specified note, regardless of cached IDs", async () => {
  const { docs, index, reads } = fixture();
  docs.get("other").push(block("one", "Other answer"));
  const link = "/workspace/w/other?mode=page&blockIds=one";
  await index.get("one", "active");
  reads.length = 0;
  assert.equal((await index.search(link))[0]?.doc, "other");
  assert.deepEqual(reads, [["other", ["one"]]]);
  const full = "https://notes.example/workspace/%77/%6Fther?blockIds=one";
  assert.equal((await index.search(full, "one"))[0]?.text, "Other answer");
  assert.equal(
    (await index.search(full.replace("=one", "=%6Fne%2Ctwo")))[0]?.doc,
    "other",
  );
  assert.deepEqual(
    await index.search(full.replace("=one", "=one.invalid")),
    [],
  );
  assert.deepEqual(
    await index.search("https://elsewhere.test/doc?blockIds=one"),
    [],
  );
  assert.deepEqual(
    await index.search("/workspace/w/active?blockIds=one", "one"),
    [],
  );
  assert.deepEqual(
    await index.search("/workspace/elsewhere/other?blockIds=one"),
    [],
  );
  assert.deepEqual(await index.search("/workspace/w/removed?blockIds=one"), []);
  assert.deepEqual(await index.search("/workspace/w/%ZZ?blockIds=one"), []);
  assert.equal((await index.search("answer", "one"))[0]?.doc, "other");
  docs.get("other").pop();
  assert.deepEqual(await index.search(link), []);
  assert.equal((await index.search("((one))"))[0]?.doc, "active");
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
test("code has no tags", async () => {
  const { docs, index } = fixture();
  docs.set("active", [
    block("code", "#include <a.h>\n #define b", {}, "affine:code"),
    block("text", "#include"),
  ]);
  docs.delete("other");
  assert.deepEqual(
    (await index.tags()).map(({ tag, blocks }) => [tag, blocks]),
    [["include", 1]],
  );
  assert.deepEqual(
    (await index.tagged("include")).map(({ id }) => id),
    ["text"],
  );
});
test("backlinks filter embedded, native and marked targets before pagination", async () => {
  const { ctx, docs, edit, index } = fixture();
  const token = "((one#page))";
  const inline = (id, text = token) => block(id, text, { text });
  docs.set("other", [
    block("one", "Duplicate target"),
    block(
      "copy",
      "((one))",
      { expression: "one", sourceDoc: "other" },
      "ir.abnoos.linked:transclusion",
    ),
    block("native", "Native", { blockId: "one", pageId: "other" }),
    inline("gone"),
    inline("pdf"),
    inline("mixed", `${token} ${token}`),
    inline("legacy", "((one))"),
    block(
      "right",
      "",
      { expression: "one", sourceDoc: "active" },
      "ir.abnoos.linked:transclusion",
    ),
  ]);
  const run = (linkedDoc) => ({
    insert: token,
    attributes: { linkedDoc, linkedReference: "one#page" },
  });
  const runs = new Map([
    ["gone", [run("missing")]],
    ["pdf", [run("active")]],
    ["mixed", [run("other"), { insert: " " }, run("active")]],
    ["legacy", [{ insert: "((one))" }]],
  ]);
  const opened = [];
  ctx.docs.get = async (_, id) => {
    opened.push(id);
    return { textRuns: (key) => runs.get(key) };
  };
  const links = async (target, limit = 50, offset = 0) =>
    (await index.backlinks("one", limit, offset, target)).map((row) => row.id);
  assert.deepEqual(await links(), [
    "copy",
    "native",
    "gone",
    "pdf",
    "mixed",
    "legacy",
    "right",
  ]);
  assert.deepEqual(opened, []);
  assert.deepEqual(await links("active"), ["pdf", "mixed", "right"]);
  assert.deepEqual(opened, ["other"]);
  assert.deepEqual(await links("other"), ["copy", "native", "mixed"]);
  assert.deepEqual(await links("active", 1, 1), ["mixed"]);
  assert.deepEqual(await links("active", 2, 2), ["right"]);
  runs.set("pdf", [run("other")]);
  edit("other", ["pdf"]);
  assert.deepEqual(await links("active"), ["mixed", "right"]);
  docs.get("other").shift();
  edit("other", [], ["one"]);
  assert.deepEqual(await links("active"), ["mixed", "legacy", "right"]);
  assert.deepEqual(await links("other"), []);
});

test("scoped snapshots avoid opening candidate notes and page across batches", async () => {
  const { ctx, docs, index, reads } = fixture();
  const text = "((one))";
  docs.set(
    "other",
    Array.from({ length: 70 }, (_, i) => block(String(i), text, { text })),
  );
  const read = ctx.docs.readBlocks;
  ctx.docs.readBlocks = async (ws, doc, ids, options) => {
    const blocks = await read(ws, doc, ids);
    if (!options?.textRuns) {
      return blocks;
    }
    return blocks.map((b) => ({
      ...b,
      textRuns: [
        {
          insert: text,
          attributes: {
            linkedReference: "one",
            linkedDoc: Number(b.id) >= 63 ? "active" : "missing",
          },
        },
      ],
    }));
  };
  ctx.docs.get = assert.fail;
  const rows = await index.backlinks("one", 2, 1, "active");
  assert.deepEqual(
    rows.map((row) => row.id),
    ["64", "65"],
  );
  assert.deepEqual(
    reads.map(([, ids]) => ids?.length),
    [undefined, undefined, 64, 6],
  );
});

test("continuous invalidations have a finite retry budget and recover on the next query", async () => {
  const { ctx, index, edit, docs } = fixture();
  let attempts = 0;
  ctx.docs.scan = async function* (_, { ids }) {
    attempts++;
    assert(attempts <= 3);
    for (const id of ids) {
      if (id === "active") {
        edit(id, ["one"]);
        yield { id, status: "ready", blocks: [block("one", "#stale")] };
      } else {
        yield { id, status: "ready", blocks: docs.get(id) };
      }
    }
  };
  const tags = await index.tags();
  assert.equal(attempts, 3);
  assert(!tags.some((item) => item.tag === "stale"));
  ctx.docs.scan = scan;
  assert((await index.tags()).some((item) => item.tag === "پژوهش"));
  docs.get("active")[0] = block("one", "#new");
  edit("active");
  ctx.docs.scan = async function* () {
    throw Error("interrupted");
  };
  await assert.rejects(index.tags(), /interrupted/);
  ctx.docs.scan = scan;
  assert.deepEqual(
    (await index.tagged("new")).map((item) => item.id),
    ["one"],
  );
});

test("omitted notes lose stale entries, retry only while present and recover on the next query", async () => {
  const { ctx, index, docs, edit } = fixture();
  const tags = async () => (await index.tags()).map((item) => item.tag);
  assert((await tags()).includes("work/design"));
  const reads = [];
  ctx.docs.scan = async function* (_, { ids }) {
    reads.push(...ids);
  };
  edit("other");
  assert(!(await tags()).includes("work/design"));
  assert.deepEqual(reads, ["other", "other", "other"]);
  ctx.docs.scan = scan;
  assert((await tags()).includes("work/design"));
  ctx.docs.scan = async function* (_, { ids }) {
    reads.push(...ids);
    docs.delete("other");
  };
  edit("other");
  assert(!(await tags()).includes("work/design"));
  await tags();
  assert.equal(reads.length, 4);
});

test("closing the workspace during a rich backlink read discards the result", async () => {
  const { ctx, docs, index, close } = fixture();
  docs.get("other")[0].props.text = "((one))";
  ctx.docs.get = async () => {
    close();
    return { textRuns: () => [] };
  };
  await assert.rejects(
    index.backlinks("one", 1, 0, "active"),
    /Workspace changed/,
  );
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

/** A start of the plugin with versions, and with storage that outlives it. */
function restart(saved, versions, change) {
  const read = [];
  const item = fixture((item) => {
    persistent(item, saved, versions, read);
    change?.(item);
  });
  return { ...item, read };
}
function persistent({ ctx, docs }, saved, versions, read) {
  const local = {
    async open() {
      return {
        entries: async () =>
          [...saved].map(([key, value]) => ({ key, revision: "1", value: structuredClone(value) })),
        async commit(changes) {
          for (const { key, value } of changes) {
            if (value) {
              saved.set(key, structuredClone(value));
            } else {
              saved.delete(key);
            }
          }
          return [];
        },
      };
    },
  };
  ctx.env.supports = (name) => name === "doc-reads";
  ctx.storage = { local };
  ctx.log = { warn: (...args) => assert.fail(args.join(" ")), error: assert.fail };
  ctx.docs.scan = async function* (_, { ids, since = {} }) {
    for (const id of ids) {
      const version = versions.get(id);
      if (!version || since[id] !== version) {
        read.push(id);
        yield version
          ? { id, status: "ready", blocks: docs.get(id), version }
          : { id, status: "missing" };
      }
    }
  };
}
const settle = () => new Promise(setImmediate);
const names = async (index) => (await index.tags()).map(({ tag }) => tag).sort();

test("a later start reads only the notes that changed", async () => {
  const saved = new Map();
  const versions = new Map([
    ["active", "1"],
    ["other", "1"],
  ]);
  const first = restart(saved, versions);
  const expected = await names(first.index);
  assert.deepEqual(first.read, ["active", "other"]);
  await settle();
  assert.deepEqual([...saved.keys()], ["active", "other"]);
  assert(!JSON.stringify([...saved]).includes("An answer"));

  const second = restart(saved, versions);
  assert.deepEqual(await names(second.index), expected);
  assert.deepEqual(
    (await second.index.backlinks("one")).map(({ id }) => id),
    ["two", "three", "four"],
  );
  assert.deepEqual(second.read, []);
  second.dispose();

  // One note changed elsewhere, one is gone, and one never arrived here.
  const third = restart(saved, versions);
  third.docs.set("active", [block("one", "#changed")]);
  versions.set("active", "2");
  third.docs.delete("other");
  third.docs.set("remote", undefined);
  assert.deepEqual(await names(third.index), ["changed"]);
  assert.deepEqual(third.read, ["active", "remote"]);
  await settle();
  assert.deepEqual([...saved.keys()], ["active"]);
});

test("a summary that an edit changed is never saved under the old version", async () => {
  const saved = new Map();
  const versions = new Map([
    ["active", "1"],
    ["other", "1"],
  ]);
  const first = restart(saved, versions);
  await first.index.tags();
  first.docs.get("active")[0].text = "#edited";
  versions.set("active", "2");
  first.edit("active", ["one"]);
  assert((await names(first.index)).includes("edited"));
  // Only a title changed, so nothing has to be read.
  first.edit("other");
  assert((await names(first.index)).includes("work/design"));
  await settle();
  assert.equal(saved.get("active").version, "1");

  const second = restart(saved, versions);
  second.docs.get("active")[0].text = "#edited";
  assert((await names(second.index)).includes("edited"));
  assert.deepEqual(second.read, ["active"]);
});

test("the index works without its saved summaries", async () => {
  const warnings = [];
  const versions = new Map([
    ["active", "1"],
    ["other", "1"],
  ]);
  const item = restart(new Map(), versions, ({ ctx }) => {
    ctx.log = { warn: (...args) => warnings.push(args) };
    ctx.storage.local.open = async () => {
      throw new Error("No permission");
    };
  });
  assert((await names(item.index)).includes("research"));
  item.edit("other");
  assert((await names(item.index)).includes("research"));
  await settle();
  assert.equal(warnings.length, 1);
});
