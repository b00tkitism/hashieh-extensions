// The diagram example as it ships, on the app's own surface in the kit: real
// elements, frames, connectors, locks and Undo. What needs layout and
// rendering stays in native.mjs: sizes, focus order, RTL and popups on a
// small screen.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createWorkspace, releaseFromDirectory } from "@hashieh-ext/test-kit";

import { packagePlugin } from "../../packages/cli/build.mjs";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const sdk = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
let folder;
let release;

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "kit-canvas-"));
  const { id } = await packagePlugin(join(sdk, "examples/diagram"), folder);
  release = await releaseFromDirectory(join(folder, id));
});
after(() => rm(folder, { recursive: true, force: true }));

async function setup(t) {
  const lab = await createWorkspace({ checkout, canvas: true });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(release);
  const { ui } = editor;
  const open = async () => {
    await editor.runCommand("diagram.insert");
    return ui.waitFor(() =>
      ui.panels().find((panel) => panel.title === "Quick diagram"),
    );
  };
  const closed = () => ui.waitFor(() => !ui.panels().length);
  return { lab, editor, ui, open, closed };
}

test("diagrams, connector styles, locks, frames and Undo", async (t) => {
  const { editor, ui, open, closed } = await setup(t);
  let panel = await open();
  panel.fill("Find a diagram", "unavailable");
  assert.match(panel.text, /No matching diagrams/);
  panel.fill("Find a diagram", "");
  panel.click("Elbow");
  panel.click("Decision");
  await closed();

  const { canvas } = editor;
  const surface = () => canvas.gfx.surface;
  const read = () => ({
    shapes: surface()
      .getElementsByType("shape")
      .map((item) => [item.id, item.shapeType, item.text?.toString()])
      .sort(),
    edges: surface()
      .getElementsByType("connector")
      .map((item) => [item.id, item.source.id, item.target.id, item.mode]),
    frames: surface()
      .children.filter((block) => block.flavour === "affine:frame")
      .map((block) => [
        block.id,
        block.props.title.toString(),
        Object.keys(block.props.childElementIds ?? {}).sort(),
      ]),
  });
  const scene = read();
  assert.deepEqual(scene.shapes.map((item) => item[2]).sort(), [
    "Publish",
    "Ready?",
  ]);
  const [edge, start, end] = scene.edges[0];
  assert.equal(scene.edges[0][3], 1);
  assert.deepEqual(canvas.selected.sort(), [edge, start, end].sort());

  const vertices = () =>
    [start, end].map((id) => JSON.parse(surface().getElementById(id).xywh));
  const path = () =>
    surface()
      .getElementById(edge)
      .absolutePath.map(([x, y]) => [x, y]);
  const [first, second] = vertices();
  assert.equal(second[0] - first[0], 256);
  assert.equal(second[1], first[1]);

  canvas.lock(start);
  canvas.select(edge);
  panel = await open();
  panel.click("Curve");
  const restyle = () => {
    panel.click("Canvas actions");
    ui.click("Restyle selected connectors");
  };
  restyle();
  await ui.waitFor(() => /Unlock the selection/.test(panel.text));
  assert.deepEqual(read(), scene);
  canvas.lock(start, false);
  restyle();
  await closed();
  const curved = read();
  assert.deepEqual(curved.edges[0], [edge, start, end, 2]);

  const before = path();
  surface().updateElement(end, {
    xywh: JSON.stringify([second[0], second[1] + 140, second[2], second[3]]),
  });
  await ui.waitFor(() => JSON.stringify(path()) !== JSON.stringify(before));
  assert.ok(path().some(([, y]) => y > second[1] + 112));

  canvas.gfx.viewport.setViewport(1, [
    (first[0] + second[0] + second[2]) / 2,
    first[1] + 56,
  ]);
  panel = await open();
  panel.click("Canvas actions");
  ui.click("Add empty frame");
  await closed();
  const framed = read();
  assert.equal(framed.frames[0][1], "Diagram");
  assert.ok(framed.frames[0][2].includes(start));
  assert.ok(!framed.frames[0][2].includes(end));
  editor.undo();
  assert.deepEqual(read(), curved);
  editor.redo();
  assert.deepEqual(read(), framed);

  // A diagram inside the frame joins it, and one Undo removes it all.
  panel = await open();
  panel.click("Two steps");
  await closed();
  const filled = read();
  assert.equal(filled.shapes.length, 4);
  assert.equal(filled.frames[0][2].length, framed.frames[0][2].length + 3);
  editor.undo();
  assert.deepEqual(read(), framed);
  editor.redo();
  assert.deepEqual(read(), filled);
});

test("a panel that outlived its note says so", async (t) => {
  const { editor, open } = await setup(t);
  const panel = await open();
  editor.setWritable(false);
  panel.click("Two steps");
  assert.match(panel.text, /The document changed/);
  assert.equal(editor.canvas.gfx.surface.getElementsByType("shape").length, 0);
});
