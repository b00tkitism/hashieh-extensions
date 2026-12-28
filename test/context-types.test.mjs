import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import ts from "typescript";

// Several changes touch context.d.ts at once, and one of them once put an older
// `plugin` back. The declarations still compiled, but not the plugins that
// follow docs/manifest.md.
const source = `import type { PluginContext, PluginInfo } from "@hashieh-ext/api";
export function activate(ctx: PluginContext) {
  const info: PluginInfo = ctx.plugin;
  const { activationReason, previousVersion } = ctx.plugin;
  const updated: boolean = activationReason === "update";
  const from: string | undefined = previousVersion;
  return { info, updated, from };
}
`;

test("a plugin can read why it starts from the published types", () => {
  const file = resolve("test/context-types.ts");
  const options = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2023,
    lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
    types: [],
    strict: true,
    noEmit: true,
    paths: { "@hashieh-ext/api": [resolve("packages/api/index.d.ts")] },
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, readFile, getSourceFile } = host;
  host.fileExists = (name) => name === file || fileExists(name);
  host.readFile = (name) => (name === file ? source : readFile(name));
  host.getSourceFile = (name, ...rest) =>
    name === file
      ? ts.createSourceFile(name, source, options.target)
      : getSourceFile(name, ...rest);
  const program = ts.createProgram([file], options, host);
  const problems = ts
    .getPreEmitDiagnostics(program)
    .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, "\n"));
  assert.deepEqual(problems, []);
});
