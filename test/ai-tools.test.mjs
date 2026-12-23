import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import ts from "typescript";
import { defineAITool } from "@affine-ext/api";

const root = resolve(import.meta.dirname, "..");

/** The lines of a plugin that TypeScript rejects. */
function rejected(code) {
  const file = resolve(root, "test/tools.ts");
  const options = {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
    skipLibCheck: true,
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, getSourceFile, readFile } = host;
  host.fileExists = (name) => name === file || fileExists(name);
  host.readFile = (name) => (name === file ? code : readFile(name));
  host.getSourceFile = (name, version) =>
    name === file ? ts.createSourceFile(name, code, version) : getSourceFile(name, version);
  const program = ts.createProgram([file], options, host);
  const source = program.getSourceFile(file);
  const lines = code.split("\n");
  return program
    .getSemanticDiagnostics(source)
    .map(({ start }) => lines[source.getLineAndCharacterOfPosition(start).line].trim());
}

test("the arguments and the result of a tool follow its schemas", () => {
  const good = `
    import { defineAITool, PluginError } from "@affine-ext/api";
    import type { AITool, AIToolSchema, FromSchema, PluginContext } from "@affine-ext/api";
    type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
    const same = <A, B>(value: Same<A, B>) => value;
    export const tool = defineAITool({
      id: "words.find",
      description: "Find words",
      kind: "read",
      dependsOn: "document",
      network: true,
      inputSchema: {
        type: "object",
        properties: {
          word: { type: "string", maxLength: 9 },
          sort: { type: "string", maxLength: 9, enum: ["asc", "desc"] },
          limit: { type: "integer", minimum: 1 },
          at: { type: "array", maxItems: 2, items: { oneOf: [{ type: "number" }, { type: "null" }] } },
        },
        required: ["word", "at"],
        additionalProperties: false,
      },
      outputSchema: { type: "array", maxItems: 5, items: { type: "string", maxLength: 99 } },
      async run(input, { docs, storage, signal, docId, workspace }) {
        same<typeof input, {
          word: string; at: (number | null)[]; sort?: "asc" | "desc"; limit?: number;
        }>(true);
        const doc = await docs.get(workspace, docId, { signal });
        const saved = storage.device.get("saved");
        if (!saved) throw new PluginError("invalid", "Nothing saved");
        return doc.blocks().map((block) => block.text ?? "");
      },
    });
    export function activate(ctx: PluginContext) {
      ctx.ai.registerTool(tool);
      ctx.ai.registerTool({
        id: "words.fix",
        description: "Fix words",
        kind: "propose-edit",
        inputSchema: { type: "object", properties: { id: { type: "string", maxLength: 9 } }, required: ["id"], additionalProperties: false },
        outputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
        run: ({ id }) => ({
          summary: id.trim(),
          operations: [{ type: "text.replace", blockId: id, start: 0, expected: "a", replacement: "b" }],
        }),
      });
      // The host leaves out an optional property that is undefined.
      ctx.ai.registerTool({
        id: "words.title",
        description: "Read the title",
        kind: "read",
        inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
        outputSchema: { type: "object", properties: { title: { type: "string", maxLength: 99 } }, required: [], additionalProperties: false },
        run: (_, { docs, workspace, docId }) => ({ title: docs.title(workspace, docId) }),
      });
      // Tools from before this, whose schemas TypeScript does not know.
      const schema = {} as AIToolSchema;
      const old: AITool = { id: "a", description: "a", kind: "read", inputSchema: schema, outputSchema: schema, run: (input) => input };
      ctx.ai.registerTool(old);
      same<FromSchema<AIToolSchema>, FromSchema<typeof schema>>(true);
    }
  `;
  assert.deepEqual(rejected(good), []);
  const wrong = `
    import { defineAITool } from "@affine-ext/api";
    const base = { id: "words.find", description: "Find words" } as const;
    const inputSchema = { type: "object", properties: { word: { type: "string", maxLength: 9 } }, required: [], additionalProperties: false } as const;
    const outputSchema = { type: "string", maxLength: 9 } as const;
    defineAITool({ ...base, kind: "read", inputSchema, outputSchema, run: ({ word }) => {
      word.trim();
      return "";
    } });
    defineAITool({ ...base, kind: "read", inputSchema, outputSchema, run: ({ other }) => "" });
    // Without "as const" on the whole schema, TypeScript forgets which are required.
    const loose = { type: "object" as const, properties: { word: { type: "string" as const, maxLength: 9 }, deck: { type: "string" as const, maxLength: 9 } }, required: ["word"], additionalProperties: false as const };
    defineAITool({ ...base, kind: "read", inputSchema: loose, outputSchema, run: ({ word, deck }) => {
      deck.trim();
      return word ?? "";
    } });
    defineAITool({ ...base, kind: "read", inputSchema, outputSchema, run: (_, { docs, storage, docId, workspace }) => {
      storage.device.set("a", 1);
      docs.append(workspace, docId, "a");
      return "";
    } });
  `;
  assert.deepEqual(
    rejected(wrong).map((line) => line.replace(/;$/, "")),
    [
      "word.trim()",
      'defineAITool({ ...base, kind: "read", inputSchema, outputSchema, run: ({ other }) => "" })',
      "deck.trim()",
      'storage.device.set("a", 1)',
      'docs.append(workspace, docId, "a")',
    ],
  );
});

test("defineAITool changes nothing", () => {
  const tool = {};
  assert.equal(defineAITool(tool), tool);
});
