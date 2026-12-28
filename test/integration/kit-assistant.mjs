// An assistant that reads several notes while the user moves between them and
// one of them is refused.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createAI, createWorkspace } from "@hashieh-ext/test-kit";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");

const release = {
  manifest: {
    id: "org.example.assistant",
    name: "Assistant",
    version: "1.0.0",
    sdkVersion: "1.0.0",
    tier: "stable",
    main: "dist/renderer.js",
    platforms: ["web"],
    capabilities: ["ai.generate"],
  },
  create: () => ({
    activate: (ctx) => ({
      async summarize(ids, onText, scope = "workspace") {
        const ws = ctx.workspaces.current;
        const read = {};
        for (const id of ids) {
          if (!(await ctx.docs.canRead(ws, id))) continue;
          const blocks = await ctx.docs.readBlocks(ws, id);
          read[id] = blocks
            .map((block) => block.text)
            .join(" ")
            .trim();
        }
        const chunks = [];
        for await (const chunk of ctx.ai.stream({
          prompt: "Summarise",
          context: Object.entries(read).map(([label, text]) => ({
            label,
            text,
          })),
          scope,
        })) {
          chunks.push(chunk);
          onText?.(chunk, await ctx.docs.current());
        }
        return { read, text: chunks.join("") };
      },
    }),
  }),
};

test("reads two of three notes, is refused the third, and keeps going while the user moves", async (t) => {
  const ai = createAI();
  const lab = await createWorkspace({
    checkout,
    ai,
    docs: {
      doc: { paragraphs: { a: "Plan" } },
      budget: { paragraphs: { b: "Costs" }, state: "closed" },
      private: {
        paragraphs: { c: "Secret" },
        state: "closed",
        readable: false,
      },
    },
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(release);

  let release2;
  const second = new Promise((done) => (release2 = done));
  ai.enqueue({ chunks: ["Both ", { text: "notes", wait: second }] });
  const seen = [];
  const summary = editor.exports.summarize(
    ["doc", "budget", "private"],
    (chunk, doc) => {
      seen.push([chunk, doc.id]);
      if (chunk === "Both ") {
        editor.navigate("budget").then(release2);
      }
    },
  );
  const { read, text } = await summary;
  assert.deepEqual(read, { doc: "Plan", budget: "Costs" });
  assert.equal(text, "Both notes");
  assert.deepEqual(seen, [
    ["Both ", "doc"],
    ["notes", "budget"],
  ]);
  assert.deepEqual(ai.calls[0].context, [
    { label: "doc", text: "Plan" },
    { label: "budget", text: "Costs" },
  ]);
  assert.equal(editor.docId, "budget");
  assert.equal(editor.doc.id, "budget");

  // A request about the open note ends when the user opens another one.
  let release3;
  ai.enqueue({
    chunks: [
      "One ",
      { text: "note", wait: new Promise((done) => (release3 = done)) },
    ],
  });
  await assert.rejects(
    editor.exports.summarize(
      ["doc"],
      () => editor.navigate("doc").then(release3),
      "document",
    ),
    { code: "stale_context" },
  );

  editor.docs.setReadable("budget", false);
  ai.enqueue({ chunks: ["Only the plan"] });
  assert.deepEqual((await editor.exports.summarize(["doc", "budget"])).read, {
    doc: "Plan",
  });
});
