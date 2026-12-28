// The Knowledge graph plugin as it ships: its layout runs in the worker of the
// package, fed by the scan of real notes.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

import { packagePlugin } from "../../packages/cli/build.mjs";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const sdk = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

test("the graph is laid out in its worker and the worker ends with the panel", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "kit-graph-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const { id } = await packagePlugin(
    join(sdk, "addons/knowledge-graph"),
    folder,
  );
  const lab = await createWorkspace({ checkout, dom: true, worker: "threads" });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(await releaseFromDirectory(join(folder, id)));
  await editor.runCommand("graph.open");
  const panel = await editor.ui.waitFor(() => editor.ui.panels()[0]);
  const canvas = panel.element.querySelector("canvas");
  await editor.ui.waitFor(() => canvas.dataset.ready === "true", {
    timeout: 20_000,
  });
  const workers = () =>
    editor.context.diagnostics.snapshot().resources.worker ?? 0;
  assert.equal(workers(), 1);
  panel.close();
  await editor.ui.waitFor(() => !editor.ui.panels().length);
  assert.equal(workers(), 0);
});
