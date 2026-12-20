import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["addons/knowledge-graph/model.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const { summarize, connect, filter, watchGraph } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);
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
          if (id === "13") return;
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
        if (left || count === reads) return;
        count = reads;
        resolve({ graph, hide: () => hide() });
      });
    });
  const first = await next();
  first.hide();
  assert.equal(peak, 4);
  assert.equal(reads, 15);
  assert.equal(opens, 1);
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
