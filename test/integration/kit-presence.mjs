// examples/live-counter between editors of the test kit.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import { createWorkspace } from "@hashieh-ext/test-kit";
import { build } from "esbuild";

const checkout = process.argv[2] ?? "../affine";
const example = resolve(import.meta.dirname, "../../examples/live-counter");
const settle = () => new Promise((resolve) => setTimeout(resolve, 40));

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), "live-counter-"));
  t.after(() => rm(root, { recursive: true }));
  const lab = await createWorkspace({
    checkout,
    paragraphs: { first: "Votes" },
  });
  t.after(() => lab.dispose());
  const manifest = JSON.parse(
    await readFile(join(example, "affine-plugin.json"), "utf8"),
  );
  return {
    lab,
    async open(name) {
      // Each device loads its own copy of the plugin.
      const outfile = join(root, `${crypto.randomUUID()}.mjs`);
      await build({
        entryPoints: [join(example, "counter.ts")],
        outfile,
        bundle: true,
        format: "esm",
        alias: {
          "@hashieh-ext/api": resolve(example, "../../packages/api/errors.js"),
        },
      });
      const { openCounter } = await import(pathToFileURL(outfile));
      const editor = await lab.editor(name);
      await editor.install({ manifest, create: () => ({ activate() {} }) });
      const views = [];
      const counter = openCounter(editor.doc, "first", (view) =>
        views.push(view),
      );
      await settle();
      return { editor, counter, views, last: () => views.at(-1) };
    },
  };
}

test("counts made offline at the same time add up after reconnecting", async (t) => {
  const { lab, open } = await setup(t);
  const ada = await open("Ada");
  const riley = await open("Riley");
  assert.equal(ada.last().people, "Riley");
  assert.equal(riley.last().people, "Ada");
  assert.equal(ada.last().status, "Up to date");
  ada.editor.setOnline(false);
  assert.equal(riley.last().people, "Ada (connection lost)");
  ada.counter.add();
  ada.counter.add();
  riley.counter.add();
  await settle();
  assert.equal(ada.last().status, "Offline, 2 to send");
  await lab.sync();
  assert.deepEqual([ada.last().count, riley.last().count], [2, 1]);
  ada.editor.setOnline(true);
  await lab.sync();
  await settle();
  assert.deepEqual([ada.last().count, riley.last().count], [3, 3]);
  assert.equal(ada.last().status, "Up to date");
  assert.equal(riley.last().people, "Ada");
});

test("losing the right to edit turns an editor into a viewer and back", async (t) => {
  const { lab, open } = await setup(t);
  const ada = await open("Ada");
  const riley = await open("Riley");
  riley.editor.setWritable(false);
  await settle();
  assert.equal(riley.last().canWrite, false);
  assert.equal(riley.last().people, "Ada");
  assert.equal(ada.last().people, "Riley (viewing)");
  assert.throws(() => riley.counter.add(), { code: "read_only" });
  ada.counter.add();
  await lab.sync();
  await settle();
  assert.equal(riley.last().count, 1);
  riley.editor.setWritable(true);
  await settle();
  assert.equal(ada.last().people, "Riley");
  riley.editor.setReadable(false);
  await settle();
  assert.equal(ada.last().people, "", "Nobody without access is listed");
  assert.equal(riley.last().status, "No access to this document");
  assert.equal(riley.last().canWrite, false);
});

test("closing the panel leaves nothing behind", async (t) => {
  const { lab, open } = await setup(t);
  const ada = await open("Ada");
  const riley = await open("Riley");
  riley.counter.dispose();
  const { length } = riley.views;
  assert.equal(ada.last().people, "", "Leaving is no lost connection");
  ada.counter.add();
  await lab.sync();
  await settle();
  assert.equal(riley.views.length, length);
  assert.equal(riley.editor.doc.presence.peers("first").length, 1);
});
