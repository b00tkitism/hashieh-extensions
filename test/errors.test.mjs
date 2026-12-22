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
      contents: `import { PluginError } from "@affine-ext/api";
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
