import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import ts from "typescript";
import { defineAITool } from "@hashieh-ext/api";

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
    import { defineAITool, PluginError } from "@hashieh-ext/api";
    import type { AITool, AIToolSchema, FromSchema, PluginContext } from "@hashieh-ext/api";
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
      // Without an open note, a tool for the workspace has no docId.
      ctx.ai.registerTool({
        id: "words.count",
        description: "Count all words",
        kind: "read",
        scope: "workspace",
        inputSchema: { type: "object", properties: { deck: { type: "string", maxLength: 9 } }, required: ["deck"], additionalProperties: false },
        outputSchema: { type: "object", properties: { count: { type: "integer" } }, required: ["count"], additionalProperties: false },
        run: async ({ deck }, { docId, docs, workspace }) => {
          same<typeof docId, string | undefined>(true);
          return {
            count: deck.length + docs.list(workspace).length,
            display: { title: "Words", markdown: "**9**", links: [{ docId: docId ?? "a", label: "Open" }] },
          };
        },
      });
      void ctx.ai.openChat({ prompt: "Why?", context: [{ label: "Card", text: "x" }] }).then((isOpen) => isOpen === true);
      void ctx.ai.openChat();
      // A proposal needs no schema for its result.
      ctx.ai.registerTool({
        id: "words.remind",
        description: "Suggest a reminder",
        kind: "propose-action",
        inputSchema: { type: "object", properties: { id: { type: "string", maxLength: 9 } }, required: ["id"], additionalProperties: false },
        run: ({ id }) => ({ summary: "Remind", details: [{ label: "Word", value: id.trim() }] }),
        confirm: async ({ id }, { signal }) => { id.trim(); signal.throwIfAborted(); },
        onSettled: (status, { id }) => { const known: "applied" | "rejected" | "stale" | "failed" = status; id.trim() + known; },
      });
      void ctx.ai.review({
        summary: "All operations",
        documents: [{ docId: "a", operations: [
          { type: "block.insert", at: { after: "a" }, blocks: [{ flavour: "affine:paragraph", text: "x" }] },
          { type: "block.update", blockId: "a", expected: { props: { checked: false } }, patch: { checked: true } },
          { type: "block.move", blockId: "a", expected: { text: "x" }, to: { parent: "b" } },
          { type: "block.delete", blockId: "a", expected: { text: "x" }, recursive: true },
          { type: "doc.meta", expected: { title: "x" }, patch: { title: "y" } },
          { type: "canvas.frame", key: "f", bounds: [0, 0, 9, 9], children: [{ id: "a" }, { key: "b" }] },
          { type: "canvas.update", id: "a", expected: { kind: "shape", text: "x" }, patch: { kind: "shape", text: "y" } },
          { type: "canvas.remove", id: "a", expected: { kind: "shape" }, connectors: "remove" },
        ] }],
      }).then(async ({ status, results, undo }) => { if (status === "applied") await undo?.(); return results[0].docId; });
      // @ts-expect-error An action has to say what it does.
      ctx.ai.registerTool({ id: "a", description: "a", kind: "propose-action", inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false }, run: () => ({ summary: "a", details: [] }) });
      // Tools from before this, whose schemas TypeScript does not know.
      const schema = {} as AIToolSchema;
      const old: AITool = { id: "a", description: "a", kind: "read", inputSchema: schema, outputSchema: schema, run: (input) => input };
      ctx.ai.registerTool(old);
      const plan = { type: "object", properties: { summary: { type: "string", maxLength: 9 }, operations: { type: "array", maxItems: 0, items: schema } }, required: ["summary", "operations"], additionalProperties: false } as const;
      const edit = { id: "b", description: "b", kind: "propose-edit", run: () => ({ summary: "a", operations: [] }) } as const;
      ctx.ai.registerTool({ ...edit, inputSchema: schema, outputSchema: plan });
      ctx.ai.registerTool({ ...edit, inputSchema: schema, outputSchema: schema });
      ctx.ai.registerTool({ ...edit, inputSchema: schema });
      same<FromSchema<AIToolSchema>, FromSchema<typeof schema>>(true);
    }
  `;
  assert.deepEqual(rejected(good), []);
  const wrong = `
    import { defineAITool } from "@hashieh-ext/api";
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
    const shown = { type: "object", properties: { count: { type: "integer" } }, required: ["count"], additionalProperties: false } as const;
    defineAITool({ ...base, kind: "read", scope: "workspace", inputSchema, outputSchema: shown, run: (_, { docId }) => {
      docId.trim();
      return { count: 1 };
    } });
    // The host refuses a schema that no plan fits.
    const empty = { type: "object", properties: {}, required: [], additionalProperties: false } as const;
    const plan = { summary: "a", operations: [] };
    defineAITool({ ...base, kind: "propose-edit", inputSchema, outputSchema: empty, run: () => plan });
    defineAITool({ ...base, kind: "propose-action", inputSchema, outputSchema: shown, run: () => ({ summary: "a", details: [] }), confirm() {} });
  `;
  assert.deepEqual(
    // One line can have an error for each form of a tool.
    [...new Set(rejected(wrong).map((line) => line.replace(/;$/, "")))],
    [
      "word.trim()",
      'defineAITool({ ...base, kind: "read", inputSchema, outputSchema, run: ({ other }) => "" })',
      "deck.trim()",
      'storage.device.set("a", 1)',
      'docs.append(workspace, docId, "a")',
      "docId.trim()",
      'defineAITool({ ...base, kind: "propose-edit", inputSchema, outputSchema: empty, run: () => plan })',
      'defineAITool({ ...base, kind: "propose-action", inputSchema, outputSchema: shown, run: () => ({ summary: "a", details: [] }), confirm() {} })',
    ],
  );
});

test("defineAITool changes nothing", () => {
  const tool = {};
  assert.equal(defineAITool(tool), tool);
});
