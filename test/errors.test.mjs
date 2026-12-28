import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";
import { rewrite } from "../packages/cli/build.mjs";
import { AIError, PluginError } from "../packages/api/errors.js";

const host = (name, code) =>
  Object.assign(new Error("Message for people"), { name, code });

test("errors from the host's own classes match the SDK classes", () => {
  const conflict = host("PluginError", "conflict");
  assert(conflict instanceof PluginError);
  assert(!(conflict instanceof AIError));
  const quota = host("AIError", "quota");
  assert(quota instanceof AIError);
  assert(quota instanceof PluginError);
  for (const value of [
    new Error("conflict"),
    host("DOMException", "conflict"),
    host("PluginError", 20),
    { name: "PluginError", code: "conflict" },
    undefined,
    "PluginError",
  ]) {
    assert(!(value instanceof PluginError), String(value));
    assert(!(value instanceof AIError), String(value));
  }
});

test("a plugin can throw and extend the SDK classes", () => {
  const cause = new Error("cause");
  const error = new PluginError("busy", "Try later", {
    retryAfterMs: 50,
    cause,
  });
  assert(error instanceof Error && error instanceof PluginError);
  assert.equal(error.name, "PluginError");
  assert.equal(error.code, "busy");
  assert.equal(error.message, "Try later");
  assert.equal(error.retryAfterMs, 50);
  assert.equal(error.cause, cause);
  assert.equal(new PluginError("invalid", "x").retryAfterMs, undefined);

  class ImportError extends PluginError {
    name = "ImportError";
  }
  const own = new ImportError("invalid", "Bad file");
  assert(own instanceof ImportError && own instanceof PluginError);
  assert(!(error instanceof ImportError));
  assert(!(host("PluginError", "invalid") instanceof ImportError));

  const denied = new AIError("permission_denied", "Not now");
  assert(denied instanceof AIError && denied instanceof PluginError);
  assert.equal(denied.name, "AIError");
});

test("importing only the errors bundles no React", async () => {
  const { outputFiles } = await build({
    stdin: {
      contents: `import { PluginError } from "@hashieh-ext/api";
        export const check = error => error instanceof PluginError;`,
      resolveDir: import.meta.dirname,
    },
    bundle: true,
    format: "esm",
    write: false,
    plugins: [rewrite("stable")],
  });
  const [{ text }] = outputFiles;
  assert(!text.includes("__AFFINE_EXT__"), text);
  assert(text.length < 2500, `${text.length} characters`);
});

async function load(entry, plugins = []) {
  const { outputFiles } = await build({
    entryPoints: [entry],
    format: "esm",
    bundle: true,
    write: false,
    plugins,
  });
  return import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].contents).toString("base64")
  );
}
const refused = new PluginError("read_only", "Read-only document");

test("a failed React view shows its message without a class name", async (t) => {
  let boundary;
  globalThis.__createRoot = () => ({
    render: (element) => (boundary = element.type),
  });
  t.after(() => delete globalThis.__createRoot);
  const { mountReact } = await load("packages/api/mount.js", [
    {
      name: "root",
      setup({ onResolve, onLoad }) {
        onResolve({ filter: /^react-dom\/client$/ }, ({ path }) => ({
          path,
          namespace: "root",
        }));
        onLoad({ filter: /./, namespace: "root" }, () => ({
          contents: "export const createRoot = globalThis.__createRoot;",
        }));
      },
    },
  ]);
  mountReact(() => null)({}, {});
  for (const [reason, text] of [
    [refused, "Read-only document"],
    [new DOMException("", "AbortError"), "AbortError"],
    ["Plain text", "Plain text"],
  ]) {
    assert.equal(boundary.getDerivedStateFromError(reason).error, text);
  }
});

test("shared buttons and the diagram example show failures without a class name", async (t) => {
  t.after(() => {
    delete globalThis.document;
    delete globalThis.alert;
  });
  const element = () => ({ style: {}, setAttribute() {}, append() {} });
  const created = [];
  globalThis.document = {
    createElement: () => created[created.push(element()) - 1],
  };
  const alerts = [];
  globalThis.alert = (text) => alerts.push(text);
  const { button } = await load("shared/ui.ts");
  await button("Save", () => {
    throw refused;
  }).onclick();
  assert.deepEqual(alerts, ["Read-only document"]);

  const { activate } = await load("examples/diagram/renderer.ts");
  let run;
  let rows;
  const canvas = { active: true, docId: "doc", readonly: false };
  canvas.viewport = () => ({ center: [0, 0], width: 1, height: 1, zoom: 1 });
  const doc = { id: "doc", canWrite: true };
  doc.transact = () => {
    throw refused;
  };
  activate({
    canvas: { open: async () => canvas },
    commands: { register: (_, fn) => (run = fn) },
    docs: { current: async () => doc },
    ui: {
      controls: {
        searchableList: (_, items) => {
          rows = items;
          return element();
        },
        toolbar: element,
        menu: element,
        layout: element,
      },
      openPanel: (_, mount) => mount(element(), { close: assert.fail }),
    },
  });
  created.length = 0;
  await run();
  rows[0].onClick();
  assert(created.some((el) => el.textContent === "Read-only document"));
});
