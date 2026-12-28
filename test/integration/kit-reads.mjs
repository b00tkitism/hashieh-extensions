import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createWorkspace } from "@hashieh-ext/test-kit";

const checkout = process.argv[2] ?? "../affine";

test("an index can be brought up to date from versions and records", async (context) => {
  const lab = await createWorkspace({ checkout });
  context.after(() => lab.dispose());
  const editor = await lab.editor("Index");
  await editor.install({
    manifest: {
      id: "org.example.index",
      name: "Index",
      version: "1.0.0",
      sdkVersion: "1.0.0",
      tier: "stable",
      main: "dist/renderer.js",
      platforms: ["web"],
      capabilities: ["workspace.write"],
    },
    create: () => ({ activate: () => ({}) }),
  });
  const { docs, env, workspaces } = editor.context;
  assert(env.supports("doc-reads"));
  assert.equal(editor.doc.ready, true);
  const read = async (since) => {
    const notes = [];
    for await (const note of docs.scan(workspaces.current, { records: true, since })) {
      notes.push(note);
    }
    return notes;
  };
  const [first] = await read();
  assert.equal(first.status, "ready");
  assert.deepEqual(await docs.versions(workspaces.current), { doc: first.version });
  assert.deepEqual(await read({ doc: first.version }), []);
  editor.doc.transact(() => editor.doc.records("first").set("due", 1));
  const [changed] = await read({ doc: first.version });
  assert.notEqual(changed.version, first.version);
  assert.deepEqual(changed.blocks.find((block) => block.id === "first").records, { due: 1 });
});

test("Block index keeps its summaries over a restart", async (context) => {
  const folder = new URL("../../plugins/block-index/", import.meta.url);
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("renderer.ts", folder))],
    bundle: true,
    format: "esm",
    write: false,
  });
  const { activate } = await import(
    "data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64")
  );
  const manifest = JSON.parse(await readFile(new URL("affine-plugin.json", folder), "utf8"));
  const lab = await createWorkspace({ checkout, paragraphs: { first: "Read #books" } });
  context.after(() => lab.dispose());
  const editor = await lab.editor("Reader");
  let reads = 0;
  await editor.install({
    manifest: { ...manifest, capabilities: [...manifest.capabilities, "workspace.write"] },
    create: () => ({
      activate: (ctx) =>
        activate({
          ...ctx,
          docs: {
            ...ctx.docs,
            async *scan(...args) {
              for await (const note of ctx.docs.scan(...args)) {
                reads++;
                yield note;
              }
            },
          },
        }),
    }),
  });
  const tags = async () => (await editor.exports.tags()).map(({ tag }) => tag);
  assert.deepEqual(await tags(), ["books"]);
  assert.equal(reads, 1);
  // Saving goes on behind the answer.
  const { local } = editor.context.storage;
  const { current } = editor.context.workspaces;
  const { doc: version } = await editor.context.docs.versions(current);
  const summaries = await local.open("summaries");
  for (let left = 100; left && !(await summaries.keys()).length; left--) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.equal((await summaries.get("doc")).value.version, version);

  await editor.restart();
  assert.deepEqual(await tags(), ["books"]);
  assert.equal(reads, 1);
  editor.doc.transact(() => editor.doc.setText("first", "Read #papers"));
  await editor.restart();
  assert.deepEqual(await tags(), ["papers"]);
  assert.equal(reads, 2);
});
