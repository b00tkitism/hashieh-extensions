import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["addons/excalidraw/ai.ts"],
  bundle: true,
  format: "esm",
  write: false,
});
const { registerDiagramTool } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64")
);
function fixture() {
  let tool;
  const controller = new AbortController();
  const canvas = {
    active: true,
    workspaceId: "workspace",
    docId: "doc",
    readonly: false,
    suspended: false,
    viewport: () => ({ center: [1000, 500] }),
    contains: (id) => id === "existing",
    element: () => ({ kind: "shape" }),
    locked: () => false,
    insertElement: assert.fail,
  };
  const context = {
    ai: {
      registerTool: (value) => {
        tool = value;
        return { dispose() {} };
      },
    },
    canvas: { current: () => canvas },
    storage: new Proxy({}, { get: assert.fail }),
  };
  registerDiagramTool(context);
  const input = {
    summary: "Review this flow",
    nodes: [
      { key: "edge-0", label: "Start 🌏" },
      { key: "attachment", label: "Review", shape: "diamond" },
    ],
    edges: [{ source: "edge-0", target: "attachment" }],
  };
  return {
    canvas,
    input,
    tool,
    controller,
    context,
    invoke: () =>
      tool.run(input, { workspaceId: "workspace", docId: "doc", signal: controller.signal }),
  };
}

test("diagram consumers return only inert native operations with collision-free keys", () => {
  const state = fixture();
  assert.equal(state.tool.kind, "propose-edit");
  assert.equal(state.tool.editor, "edgeless");
  state.input.attachTo = "existing";
  const result = state.invoke();
  assert.equal(result.operations.length, 4);
  assert.equal(new Set(result.operations.map((operation) => operation.key)).size, 4);
  assert.deepEqual(result.operations[0].bounds, [750, 450, 220, 100]);
  assert.equal(result.operations[1].shape, "diamond");
  assert.deepEqual(result.operations[2].source, { key: "node-0" });
  assert.deepEqual(result.operations[3].source, { id: "existing" });
  assert.equal(result.operations[0].text, "Start 🌏");
});

for (const failure of [
  "duplicate",
  "missing",
  "self",
  "duplicate edge",
  "label",
  "key",
  "geometry",
]) {
  test(`invalid ${failure} diagram input never yields partial operations`, () => {
    const state = fixture();
    if (failure === "duplicate") state.input.nodes[1].key = state.input.nodes[0].key;
    if (failure === "missing") state.input.edges[0].target = "absent";
    if (failure === "self") state.input.edges[0].target = state.input.edges[0].source;
    if (failure === "duplicate edge") state.input.edges.push({ ...state.input.edges[0] });
    if (failure === "label") state.input.nodes[0].label = "\ud800";
    if (failure === "key") state.input.nodes[0].key = "bad key";
    if (failure === "geometry") state.canvas.viewport = () => ({ center: [Infinity, 0] });
    const expected =
      failure === "geometry"
        ? { code: "invalid_request" }
        : { name: "PluginError", code: "invalid", message: /^(nodes|edges)\[\d\] / };
    assert.throws(state.invoke, expected);
  });
}

for (const failure of [
  "closed",
  "readonly",
  "suspended",
  "document",
  "workspace",
  "locked",
  "connector",
  "missing endpoint",
  "cancelled",
]) {
  test(`${failure} canvas cannot produce a diagram proposal`, () => {
    const state = fixture();
    if (failure === "closed") state.canvas.active = false;
    if (failure === "readonly") state.canvas.readonly = true;
    if (failure === "suspended") state.canvas.suspended = true;
    if (failure === "document") state.canvas.docId = "other";
    if (failure === "workspace") state.canvas.workspaceId = "other";
    if (failure === "locked") {
      state.input.attachTo = "existing";
      state.canvas.locked = () => true;
    }
    if (failure === "connector") {
      state.input.attachTo = "existing";
      state.canvas.element = () => ({ kind: "connector" });
    }
    if (failure === "missing endpoint") state.input.attachTo = "absent";
    if (failure === "cancelled") state.controller.abort();
    assert.throws(state.invoke);
  });
}
