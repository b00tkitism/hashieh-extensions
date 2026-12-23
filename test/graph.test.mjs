import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { diagnostics, scan } from "./scan-fixture.mjs";

const { outputFiles } = await build({
  entryPoints: ["addons/knowledge-graph/model.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const {
  summarize,
  connect,
  filter,
  watchGraph: watch,
} = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);
const watchGraph = (ctx, ws) =>
  watch({ ...ctx, diagnostics, docs: { scan, ...ctx.docs } }, ws);
const block = (id, text = "", props = {}, flavour = "affine:paragraph") => ({
  id,
  text,
  flavour,
  children: [],
  props: { text, ...props },
});
const note = (id, title, blocks = []) => summarize("ws", id, title, blocks);

test("native marks, embeds, internal URLs, wiki links, block and PDF references", () => {
  const a = summarize(
    "ws",
    "a",
    "A",
    [
      block(
        "1",
        " #آسمان #Moon [[Atlas|A]] ((bb#note)) ((bb)) /workspace/ws/path?blockIds=123",
      ),
      block("2", "", { pageId: "embed" }, "affine:embed-linked-doc"),
      block(
        "3",
        "[[Ignore]]",
        { sourceDoc: "copy" },
        "ir.abnoos.linked:transclusion",
      ),
      block("4", "[[Ignore]] #code", "", "affine:code"),
      block(
        "5",
        "((ambiguous)) [[Duplicate]] [[missing]] [[A]] /workspace/other/ignore",
      ),
    ],
    {
      textRuns: () => [
        {
          insert: " ",
          attributes: { reference: { pageId: "rich", type: "LinkedPage" } },
        },
        {
          insert: "link",
          attributes: { link: "https://site.test/workspace/ws/url" },
        },
        {
          insert: "((target))",
          attributes: { linkedReference: "target", linkedDoc: "source" },
        },
      ],
    },
  );
  const graph = connect([
    a,
    note("b", "Atlas", [block("bb", "[[A]]")]),
    note("ignore", "Ignore"),
    note("d1", "Duplicate", [block("ambiguous")]),
    note("d2", "Duplicate", [block("ambiguous")]),
    ...["rich", "path", "embed", "copy", "url", "source"].map((id) =>
      note(id, id),
    ),
  ]);
  assert.deepEqual([...graph.neighbors.get("a")].sort(), [
    "b",
    "copy",
    "embed",
    "path",
    "rich",
    "source",
    "url",
  ]);
  assert.equal(graph.edges.length, 8);
  assert.deepEqual([...a.tags], ["آسمان", "moon"]);
  assert.equal(filter(graph, "#آسمان #MOON", "all").notes[0].id, "a");
  assert.equal(filter(graph, "ATL", "local", "a").notes[0].id, "b");
  assert.equal(filter(graph, "", "isolated").notes.length, 3);
  assert.equal(filter(graph, "", "linked").notes.length, 8);
  assert.equal(filter(graph, "", "local", "b").edges.length, 2);
});

test("a missing linked note cannot redirect a PDF or block edge to a reused ID", () => {
  const other = note("other", "Other", [block("shared")]);
  const inspect = (insert, linkedReference) => {
    const source = summarize("ws", "from", "From", [block("body", insert)], {
      textRuns: () => [
        { insert, attributes: { linkedReference, linkedDoc: "deleted" } },
      ],
    });
    return connect([source, other]).edges;
  };
  assert.deepEqual(inspect("((shared)) ((shared)) after", "shared"), []);
  assert.deepEqual(inspect("((shared#note))", "shared#note"), []);
  assert.deepEqual(inspect("((shared#note)) ((shared))", "shared#note"), [
    { from: "from", to: "other" },
  ]);
  const attributes = { linkedDoc: "deleted", linkedReference: "shared" };
  const split = summarize("ws", "from", "From", [block("body", "((shared))")], {
    textRuns: () => [
      { insert: "((sh", attributes },
      { insert: "ared))", attributes: { ...attributes, bold: true } },
    ],
  });
  assert.deepEqual(connect([split, other]).edges, []);
});

test("leftover formatting outside a reference does not create graph edges", () => {
  const summarizeRun = (insert) =>
    summarize("ws", "from", "From", [block("body", insert)], {
      textRuns: () => [
        {
          insert,
          attributes: { linkedDoc: "other", linkedReference: "shared" },
        },
      ],
    });
  const other = note("other", "Other", [block("shared")]);
  assert.deepEqual(connect([summarizeRun("edited"), other]).edges, []);
  assert.deepEqual(connect([summarizeRun("((shared)) after"), other]).edges, [
    { from: "from", to: "other" },
  ]);
});

test("a rich snapshot supplies both native and linked marks without opening notes", async () => {
  const opened = [];
  const snapshots = [];
  const cache = watchGraph(
    {
      signal: new AbortController().signal,
      log: console,
      docs: {
        list: () => ["from", "to", "native"],
        title: (_, id) => id,
        onDidChange: () => ({ dispose() {} }),
        async readBlocks(_, id, ids, options) {
          snapshots.push([id, ids, options]);
          if (id !== "from") {
            return [{ ...block("shared", "Other"), textRuns: [] }];
          }
          return [
            {
              ...block("body", " ((shared))"),
              textRuns: [
                {
                  insert: " ",
                  attributes: { reference: { pageId: "native" } },
                },
                {
                  insert: "((shared))",
                  attributes: { linkedDoc: "to", linkedReference: "shared" },
                },
              ],
            },
          ];
        },
        async get(_, id) {
          opened.push(id);
          throw Error("Unexpected document load");
        },
      },
    },
    { id: "ws" },
  );
  const result = await new Promise((resolve) => {
    cache.show((graph, pending) => {
      if (!pending) {
        resolve(graph);
      }
    });
  });
  cache.dispose();
  assert.deepEqual(opened, []);
  assert.deepEqual(
    snapshots,
    ["from", "to", "native"].map((id) => [id, undefined, { textRuns: true }]),
  );
  assert.deepEqual([...result.neighbors.get("from")].sort(), ["native", "to"]);
});

test("lazy scan, bounded concurrency, rename, delete, storage update, close and disposal", async () => {
  const docs = new Map(
    Array.from({ length: 15 }, (_, i) => [String(i), `Doc ${i}`]),
  );
  let event,
    reads = 0,
    inflight = 0,
    peak = 0,
    disposed = false,
    opens = 0;
  const cache = watchGraph(
    {
      signal: new AbortController().signal,
      log: console,
      docs: {
        list: () => [...docs.keys()],
        title: (_, id) => docs.get(id),
        onDidChange: (_, fn) => {
          event = fn;
          return {
            dispose() {
              disposed = true;
            },
          };
        },
        async readBlocks(_, id) {
          reads++;
          peak = Math.max(peak, ++inflight);
          await new Promise((resolve) => setImmediate(resolve));
          inflight--;
          if (id === "13") {
            return;
          }
          return [block("b" + id, id === "1" ? "[[Doc 2]]" : "")];
        },
        get: async () => {
          opens++;
          return { textRuns: () => [] };
        },
      },
    },
    { id: "ws" },
  );
  assert.equal(reads, 0);
  let count = 0;
  const next = () =>
    new Promise((resolve) => {
      const hide = cache.show((graph, left) => {
        if (left || count === reads) {
          return;
        }
        count = reads;
        resolve({ graph, hide: () => hide() });
      });
    });
  const first = await next();
  first.hide();
  assert.equal(peak, 4);
  assert.equal(reads, 15);
  assert.equal(opens, 0);
  assert.equal(first.graph.edges.length, 1);
  assert(first.graph.notes.find((n) => n.id === "13").missing);
  docs.delete("12");
  event({ docId: "12" });
  docs.set("2", "New title");
  event({ docId: "2" });
  assert.equal(reads, 15);
  const second = await next();
  assert.equal(second.graph.notes.length, 14);
  assert.equal(second.graph.edges.length, 0);
  assert.equal(reads, 17);
  cache.dispose();
  assert(disposed);
});

test("a note trashed while reading a batch cannot return through a late snapshot", async (t) => {
  const ids = new Set(["from", "to"]);
  const gate = Promise.withResolvers();
  let change;
  const cache = watchGraph(
    {
      signal: new AbortController().signal,
      log: console,
      docs: {
        list: () => [...ids],
        title: (_, id) => id,
        onDidChange(_, fn) {
          change = fn;
          return { dispose() {} };
        },
        async readBlocks(_, id) {
          await gate.promise;
          return [
            { ...block(id, id === "from" ? "[[to]]" : ""), textRuns: [] },
          ];
        },
      },
    },
    { id: "ws" },
  );
  t.after(() => cache.dispose());
  const updates = [];
  let settled = Promise.withResolvers();
  cache.show((graph, remaining) => {
    updates.push(graph.notes.map((note) => note.id));
    if (!remaining) {
      settled.resolve(graph);
    }
  });
  ids.delete("to");
  change({ docId: "to", added: [], changed: [], removed: [] });
  gate.resolve();
  const trashed = await settled.promise;
  assert.deepEqual(
    trashed.notes.map((note) => note.id),
    ["from"],
  );
  assert.deepEqual(trashed.edges, []);
  assert(!updates.flat().includes("to"));
  settled = Promise.withResolvers();
  ids.add("to");
  change({ docId: "to", added: [], changed: [], removed: [] });
  assert.deepEqual((await settled.promise).edges, [{ from: "from", to: "to" }]);
});

test("reopening during cancellation never publishes the old graph; repeated changes settle and refresh recovers", async (t) => {
  const gate = Promise.withResolvers();
  let calls = 0;
  const cache = watchGraph(
    {
      signal: new AbortController().signal,
      log: console,
      docs: {
        list: () => ["note"],
        title: () => "Note",
        onDidChange: () => ({ dispose() {} }),
        async *scan() {
          calls++;
          if (calls === 1) {
            await gate.promise;
            yield {
              id: "note",
              status: "ready",
              blocks: [block("old", "#old")],
            };
          } else if (calls < 5) {
            yield { id: "note", status: "changed" };
          } else {
            yield {
              id: "note",
              status: "ready",
              blocks: [block("new", "#new")],
            };
          }
        },
      },
    },
    { id: "ws" },
  );
  t.after(() => cache.dispose());
  const hide = cache.show(() => {});
  hide();
  const seen = [];
  let settled = Promise.withResolvers();
  cache.show((graph, remaining) => {
    seen.push(...graph.notes.flatMap((n) => [...n.tags]));
    if (!remaining) {
      settled.resolve(graph);
    }
  });
  gate.resolve();
  assert((await settled.promise).notes[0].missing);
  assert.equal(calls, 4);
  settled = Promise.withResolvers();
  cache.refresh();
  assert((await settled.promise).notes[0].tags.has("new"));
  assert(!seen.includes("old"));
});

test(
  "page titles survive unrelated invalidations without rereads; omitted notes retry and recover",
  { timeout: 4000 },
  async (t) => {
    const reads = [];
    let change;
    let title;
    let omit = true;
    const cache = watchGraph(
      {
        signal: new AbortController().signal,
        log: console,
        docs: {
          list: () => ["page", "other"],
          title: (_, id) => (id === "page" ? title : "Other"),
          onDidChange(_, callback) {
            change = callback;
            return { dispose() {} };
          },
          async *scan(_, { ids }) {
            for (const id of ids) {
              reads.push(id);
              if (id === "other" && omit) {
                continue;
              }
              const item =
                id === "page"
                  ? block(id, "Page title", {}, "affine:page")
                  : block(id, "[[Page title]]");
              yield { id, status: "ready", blocks: [item] };
            }
          },
        },
      },
      { id: "ws" },
    );
    t.after(() => cache.dispose());
    let done = Promise.withResolvers();
    cache.show((graph, left) => {
      if (!left) {
        done.resolve(graph);
      }
    });
    const initial = await done.promise;
    assert(initial.notes.find((note) => note.id === "other").missing);
    assert.deepEqual(reads, ["page", "other", "other", "other"]);
    omit = false;
    done = Promise.withResolvers();
    change({ docId: "other" });
    assert.deepEqual((await done.promise).edges, [
      { from: "other", to: "page" },
    ]);
    assert.equal(reads.filter((id) => id === "page").length, 1);
    title = "Renamed";
    done = Promise.withResolvers();
    change({ docId: "other" });
    assert.deepEqual((await done.promise).edges, []);
    assert.equal(reads.filter((id) => id === "page").length, 2);
  },
);

test("closing mid-scan prevents more reads; stale workspace results are discarded", async () => {
  let finish,
    reads = 0,
    updates = 0;
  const gate = new Promise((resolve) => (finish = resolve));
  const cache = watchGraph(
    {
      signal: new AbortController().signal,
      log: console,
      docs: {
        onDidChange: () => ({ dispose() {} }),
        list: () => Array.from({ length: 100 }, (_, i) => String(i)),
        title: (_, id) => id,
        async readBlocks() {
          reads++;
          await gate;
          return [];
        },
      },
    },
    { id: "ws" },
  );
  const hide = cache.show(() => updates++);
  assert.equal(reads, 4);
  hide();
  cache.dispose();
  finish();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reads, 4);
  assert.equal(updates, 1);
});

test("indexed links show before notes are read, add table cells and follow the index", async (t) => {
  const gate = Promise.withResolvers();
  const titles = { a: "A", b: "B", c: "C" };
  const link = (docId, targetDocId, kind = "link") => ({
    docId,
    blockId: "x",
    targetDocId,
    kind,
  });
  let pages = [[link("a", "b"), link("a", "gone")], [link("b", "c", "cell")]];
  let changed;
  let stopped = false;
  let failing = false;
  const queries = [];
  const warnings = [];
  const cache = watchGraph(
    {
      signal: new AbortController().signal,
      log: { error: assert.fail, warn: (...args) => warnings.push(args) },
      search: {
        onDidChangeIndex(_, fn) {
          changed = fn;
          return { dispose: () => (stopped = true) };
        },
      },
      docs: {
        list: () => Object.keys(titles),
        title: (_, id) => titles[id],
        onDidChange: () => ({ dispose() {} }),
        async *scan(_, { ids }) {
          await gate.promise;
          // The link from A to B has been removed since it was indexed.
          for (const id of ids) {
            yield { id, status: "ready", blocks: [block("x", "#read")] };
          }
        },
        async references(_, { cursor, signal }) {
          assert(signal instanceof AbortSignal);
          queries.push(cursor);
          if (failing) throw new Error("no index");
          const at = Number(cursor ?? 0);
          return {
            items: pages[at] ?? [],
            cursor: at + 1 < pages.length ? String(at + 1) : undefined,
            complete: true,
          };
        },
      },
    },
    { id: "ws" },
  );
  t.after(() => cache.dispose());
  assert.deepEqual(queries, []);
  const seen = [];
  cache.show((graph, remaining) =>
    seen.push([graph.edges.map(({ from, to }) => from + to).sort(), remaining]),
  );
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  await settle();
  assert.deepEqual(queries, [undefined, "1"]);
  assert.deepEqual(seen.at(-1), [["ab", "bc"], 3]);

  gate.resolve();
  await settle();
  assert.deepEqual(seen.at(-1), [["bc"], 0]);

  const count = seen.length;
  changed({ indexing: true });
  changed({ indexing: false });
  await settle();
  assert.equal(seen.length, count);
  pages = [[link("c", "a", "cell")]];
  changed({ indexing: false });
  await settle();
  assert.deepEqual(seen.at(-1), [["ca"], 0]);

  failing = true;
  changed({ indexing: false });
  await settle();
  assert.equal(warnings.length, 1);
  assert.deepEqual(seen.at(-1), [["ca"], 0]);
  cache.dispose();
  assert(stopped);
});
