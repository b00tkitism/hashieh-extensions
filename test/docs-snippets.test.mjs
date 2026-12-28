// Every code snippet of the guides compiles against the SDK as it is now.
//
// A snippet is compiled as a module of its own. Names that it takes from the
// text around it, such as `ctx` or `docId`, are declared in `ambient` below. A
// snippet that needs another meaning of a name declares it itself.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import ts from "typescript";

const sdk = resolve(import.meta.dirname, "..");
const guides = [
  "README.md",
  "AI.md",
  ...readdirSync(join(sdk, "docs")).map((name) => `docs/${name}`),
  ...readdirSync(join(sdk, "packages")).map(
    (name) => `packages/${name}/README.md`,
  ),
].filter((name) => name.endsWith(".md"));

const api = (name) => `import("@hashieh-ext/api").${name}`;
const kit = (name) => `import("@hashieh-ext/test-kit").${name}`;
const ambient = Object.entries({
  ctx: api("PluginContext"),
  host: api("ConfigureHost"),
  ws: api("Workspace"),
  doc: api("DocHandle"),
  docId: "string",
  id: "string",
  block: "string",
  blockId: "string",
  el: "HTMLElement",
  button: "HTMLButtonElement",
  file: "File",
  url: "string",
  response: "Response",
  task: "{ version: string }",
  done: "boolean",
  editor: kit("TestEditor"),
  consumer: kit("TestRelease"),
  provider: kit("TestRelease"),
  lab: kit("TestWorkspace"),
  ai: kit("TestAI"),
  http: kit("TestHTTP"),
  t: 'import("node:test").TestContext',
  // What the surrounding text calls the reader's own values and functions.
  selectedText: "string",
  selectedBlockId: "string",
  today: "string",
  archive: "string",
  finished: "{ id: string; text: string }",
  card: "{ front: string }",
  instructions: "string",
  tools: `${api("AIChatRequest")}["tools"]`,
  colors: "{ id: string; title: string }[]",
  elementId: "string",
  html: "string",
  release: kit("TestRelease"),
  optionalProvider: kit("TestRelease"),
  blobs: `${api("PluginContext")}["storage"]["blobs"]`,
  assert: 'typeof import("node:assert/strict")',
  createWorkspace: 'typeof import("@hashieh-ext/test-kit").createWorkspace',
  createHTTP: 'typeof import("@hashieh-ext/test-kit").createHTTP',
  expectNoLeaks: 'typeof import("@hashieh-ext/test-kit").expectNoLeaks',
})
  .map(([name, type]) => `declare const ${name}: ${type};`)
  .concat(
    "declare function showRelaySetting(): void;",
    // Functions of the plugin that a snippet only calls.
    "declare function save(value: unknown): Promise<void>;",
    "declare function run(name: string, input: unknown): Promise<string>;",
    "declare function countDue(cards: Readonly<Record<string, unknown>>): number;",
    "declare function addReminder(text: string, day: string, signal: AbortSignal): Promise<void>;",
    "declare function refreshPanel(status: string): void;",
    `declare function colorOf(at: ${api("Selection")}): string | undefined;`,
    `declare function setColor(at: ${api("Selection")}, color: string): void;`,
    `declare function login(ctx: ${api("PluginContext")}): Promise<void>;`,
    `declare function firstSync(ctx: ${api("PluginContext")}): Promise<void>;`,
    "declare function startDraft(): Promise<void>;",
    `declare function showNews(ctx: ${api("PluginContext")}): void;`,
    "declare function receive(data: unknown): void;",
  )
  .join("\n");

function snippets(name) {
  const lines = readFileSync(join(sdk, name), "utf8").split("\n");
  const found = [];
  for (let line = 0; line < lines.length; line++) {
    const open = lines[line].match(/^(\s*)```(ts|tsx|js)\s*$/);
    if (!open) continue;
    const start = line + 1;
    while (lines[++line].trim() !== "```") {
      assert(line < lines.length - 1, `${name}:${start} is not closed`);
    }
    found.push({
      name,
      line: start,
      extension: open[2],
      code: lines
        .slice(start, line)
        .map((text) => text.slice(open[1].length))
        .join("\n"),
    });
  }
  return found;
}

function diagnose(files, javascript) {
  const options = {
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    moduleDetection: ts.ModuleDetectionKind.Force,
    lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
    types: ["node"],
    jsx: ts.JsxEmit.ReactJSX,
    strict: true,
    noImplicitAny: !javascript,
    allowJs: true,
    checkJs: true,
    noEmit: true,
    skipLibCheck: true,
    baseUrl: sdk,
    paths: {
      "@blocksuite/affine/*": [
        "./packages/internals/generated/upstream/blocksuite/affine/all/*",
      ],
      "@toeverything/infra": [
        "./packages/internals/generated/upstream/packages/common/infra/index.d.ts",
      ],
    },
  };
  const disk = ts.createCompilerHost(options);
  const compiler = {
    ...disk,
    directoryExists: (path) =>
      [...files.keys()].some((file) => file.startsWith(`${path}/`)) ||
      disk.directoryExists(path),
    fileExists: (path) => files.has(path) || disk.fileExists(path),
    readFile: (path) => files.get(path) ?? disk.readFile(path),
    getSourceFile: (path, language, ...rest) =>
      files.has(path)
        ? ts.createSourceFile(path, files.get(path), language, true)
        : disk.getSourceFile(path, language, ...rest),
  };
  const program = ts.createProgram([...files.keys()], options, compiler);
  return [...files.keys()].flatMap((path) => {
    const source = program.getSourceFile(path);
    return [
      ...program.getSyntacticDiagnostics(source),
      ...program.getSemanticDiagnostics(source),
    ];
  });
}

test("every code snippet in the guides compiles", () => {
  const all = guides.flatMap(snippets);
  assert(all.length > 40, `Only ${all.length} snippets were found`);
  const problems = [];
  for (const javascript of [false, true]) {
    const files = new Map([
      [join(sdk, "__snippets__/ambient.d.ts"), ambient],
      // The files of a plugin that snippets import from.
      [
        join(sdk, "__snippets__/exports.d.ts"),
        "export interface Greeter { greet(name: string): string }",
      ],
      [
        join(sdk, "__snippets__/types/ir.abnoos.block-index.d.ts"),
        "export interface BlockIndex {}",
      ],
    ]);
    const origin = new Map();
    for (const snippet of all) {
      if ((snippet.extension === "js") !== javascript) continue;
      // A declaration of a kind of module belongs in a .d.ts of its own.
      const extension = snippet.code.startsWith('declare module "*')
        ? "d.ts"
        : snippet.extension;
      const path = join(
        sdk,
        "__snippets__",
        `${snippet.name.replace(/\W/g, "_")}_${snippet.line}.${extension}`,
      );
      // A list entry of the showcase is not a statement by itself.
      const code = snippet.code.startsWith("{")
        ? `export const entries: import("../examples/showcase/common").Demo[] = [\n${snippet.code}\n];`
        : snippet.code;
      files.set(path, code);
      origin.set(path, snippet);
    }
    for (const { file, start, messageText } of diagnose(files, javascript)) {
      const snippet = origin.get(file.fileName);
      assert(snippet, `${file.fileName}: ${JSON.stringify(messageText)}`);
      const at = file.getLineAndCharacterOfPosition(start ?? 0).line;
      problems.push(
        // The wrapper of a list entry adds a line above the snippet.
        `${snippet.name}:${snippet.line + at + 1 - (snippet.code.startsWith("{") ? 1 : 0)} ${ts.flattenDiagnosticMessageText(messageText, " ")}`,
      );
    }
  }
  assert.deepEqual(problems, []);
});

// The folder that a guide goes into has to be the one its command creates.
test("the scaffold commands of the guides work as written", (t) => {
  const create = /^(?:create-hashieh-plugin|npm create hashieh-plugin) (.+)$/;
  let checked = 0;
  for (const name of guides) {
    const text = readFileSync(join(sdk, name), "utf8");
    for (const [, block] of text.matchAll(/^```sh\n(.*?)^```$/gms)) {
      const lines = block.trim().split("\n");
      const at = lines.findIndex((line) => create.test(line));
      if (at < 0) continue;
      const root = mkdtempSync(join(tmpdir(), "affine-docs-"));
      t.after(() => rmSync(root, { recursive: true, force: true }));
      execFileSync(
        process.execPath,
        [
          join(sdk, "packages/cli/create.mjs"),
          ...create.exec(lines[at])[1].split(" "),
        ],
        { cwd: root, stdio: "pipe" },
      );
      for (const line of lines.slice(at + 1)) {
        if (!line.startsWith("cd ")) continue;
        assert(
          existsSync(join(root, line.slice(3))),
          `${name}: "${line}" after "${lines[at]}"`,
        );
      }
      checked++;
    }
  }
  assert(checked >= 3, `Only ${checked} scaffold commands were found`);
});
