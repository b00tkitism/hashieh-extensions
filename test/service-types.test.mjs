import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

import ts from "typescript";

import { packagePlugin } from "../packages/cli/build.mjs";

// The author of a consumer has the package of the provider, not its source.
test("the types in a package check what other plugins ask of it", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "service-types-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const out = join(dir, "catalog");
  await mkdir(out);
  await packagePlugin("examples/live-counter", out);
  execFileSync(process.execPath, [
    "packages/cli/bin.mjs",
    "types",
    join(out, "org.example.live-counter.zip"),
    "--out",
    join(dir, "types"),
  ]);
  await mkdir(join(dir, "node_modules/@hashieh-ext"), { recursive: true });
  await symlink(
    resolve("packages/api"),
    join(dir, "node_modules/@hashieh-ext/api"),
  );
  const source = `import type { Commands, DocsTarget, Json, PluginContext, Selection, ServiceMethods, ServiceValue } from "@hashieh-ext/api";
import "./types/org.example.live-counter";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const same = <A, B>(_: Equal<A, B>) => {};
const other = "org.example.live-counter";

declare module "@hashieh-ext/api" {
  interface PluginContracts {
    "org.example.required": {
      exports: { find(id: string): string };
      services: { find(id: string, limit?: number): Promise<{ id: string }[]> };
    };
  }
}

export async function activate(ctx: PluginContext) {
  const { plugins } = ctx;
  const contract = plugins.describe(other, "count");
  if (contract) same<typeof contract.version, string>(true);
  const count = await plugins.invoke(other, "count", [], { timeoutMs: 10, contract: "^1" });
  // @ts-expect-error The contract is a semantic version range.
  await plugins.invoke(other, "count", [], { contract: 1 });
  // @ts-expect-error Requirements must be declared capability names.
  plugins.provide({ read: () => 1 }, { requires: ["not-real"] });
  plugins.provide({ read: () => 1 }, { version: "2.0.0", requires: ["records.read"] });
  same<typeof count, number>(true);
  const called = await plugins.call("org.example.required", "find", "a", 2);
  same<typeof called, { id: string }[]>(true);
  same<string, ReturnType<typeof api.find>>(true);
  const api = plugins.exports("org.example.required");
  plugins.on(other, "added", ({ doc, count }) => {
    same<typeof doc, string>(true);
    same<typeof count, number>(true);
  });
  // @ts-expect-error It has no such method.
  await plugins.invoke(other, "counts", []);
  // @ts-expect-error The method takes text.
  await plugins.call("org.example.required", "find", 1);
  // @ts-expect-error It has no such event.
  plugins.on(other, "removed", () => {});

  // Plugins without published types still work, as do explicit ones.
  const unknown = await plugins.invoke("org.example.untyped", "x", [new Blob()]);
  same<typeof unknown, ServiceValue>(true);
  const text = await plugins.call<string>("org.example.untyped", "x", 1);
  same<typeof text, string>(true);
  const chosen = await plugins.invoke<string>(other, "newer-method");
  same<typeof chosen, string>(true);
  plugins.on<{ a: 1 }>("org.example.untyped", "x", ({ a }) => a);
  const old = plugins.exports<{ a: 1 }>("org.example.untyped");
  same<typeof old, { a: 1 }>(true);
  // @ts-expect-error Functions cannot be passed on.
  await plugins.invoke("org.example.untyped", "x", [() => {}]);

  plugins.provide({
    greet: ([name]: [string], { id, signal, callSignal }) =>
      [name, id, signal.aborted, callSignal.aborted],
    plain: (args) => {
      same<typeof args, ServiceValue[]>(true);
    },
  });
  type Mine = { add(a: number, b: number): number };
  plugins.provide({ add: async ([a, b]) => a + b } satisfies ServiceMethods<Mine>);
  // @ts-expect-error The contract promises a number.
  plugins.provide({ add: () => "3" } satisfies ServiceMethods<Mine>);
  plugins.emit("done");
  // @ts-expect-error A Map cannot be passed on.
  plugins.emit("done", new Map());

  // Commands take the same values as services.
  await ctx.commands.execute("org.example.untyped.x", new Blob(), new ArrayBuffer(1));
  // @ts-expect-error Functions cannot be passed on.
  await ctx.commands.execute("org.example.untyped.x", () => {});
  ctx.commands.register("a.file", (file: Blob, name?: string) => [file.size, name]);
  ctx.commands.register("a.notes", (target: DocsTarget) => target.docIds);
  ctx.commands.register("a.any", (value: unknown) => value);
  // As before for a handler that names no types.
  ctx.commands.register("a.json", (value) => same<typeof value, Json>(true));
  ctx.commands.register("a.old", (...values: Json[]) => values);
  // @ts-expect-error No caller can pass a function.
  ctx.commands.register("a.wrong", (value: () => void) => value());
  ctx.commands.add({ id: "a.b", title: "B", run: (file: Blob) => file.size });
  ctx.commands.add({ id: "a.c", title: "C", run: (value) => same<typeof value, Json>(true) });
  // Beside a type of their own, handlers can leave others open.
  ctx.commands.register("a.open", (note: Json, options?: unknown) => [note, options]);
  ctx.commands.register("a.import", (file: Blob, ...rest: unknown[]) => [file, rest]);
  ctx.commands.add({ id: "a.d", title: "D", run: (note: Json, options?: unknown) => [note, options] });
  // @ts-expect-error No caller can pass a function.
  ctx.commands.register("a.wrong", (note: Json, done: () => void) => done());
  // @ts-expect-error No caller can pass a function.
  ctx.commands.add({ id: "a.e", title: "E", run: (done: () => void) => done() });

  // Tables, wrappers and stand-ins can take their types from the API.
  const json = (value: Json) => value;
  type Handler = Parameters<Commands["register"]>[1];
  const handlers: Record<string, Handler> = {
    "a.one": (note: Json) => note,
    "a.two": (note) => json(note),
    "a.three": (file: Blob) => file.size,
  };
  for (const [id, handler] of Object.entries(handlers)) ctx.commands.register(id, handler);
  const added: Parameters<Commands["add"]>[0][] = [
    { id: "a.f", title: "F", run: (note: Json) => note },
    { id: "a.g", title: "G", run: (note) => json(note) },
  ];
  for (const command of added) ctx.commands.add(command);
  const register: Commands["register"] = (id, handler) => ctx.commands.register(id, handler);
  register("a.four", (note: Json) => note);
  const fake: Pick<Commands, "add" | "register"> = {
    add: (command) => ({ dispose: () => void command.run("note") }),
    register: (id: string, handler: (...args: Json[]) => unknown) => ({ dispose: () => void handler(id) }),
  };
  fake.register("a.five", (note: Json) => note);

  // An author's own helper can be generic, and its handler can leave types open.
  const names = { a: 1, b: 2 };
  const add = <T extends Json>(run: (value: T) => unknown) => ctx.commands.add({ id: "a.h", title: "H", run });
  add((value: string) => value);
  add((value) => same<typeof value, Json>(true));
  <K extends keyof typeof names>(run: (name: K) => unknown) => ctx.commands.add({ id: "a.i", title: "I", run });
  <T extends Json>(run: (at?: Selection, choice?: T) => unknown) => ctx.commands.add({ id: "a.j", title: "J", run });
  <T extends Json>(run: (value: T, options?: unknown) => unknown) => ctx.commands.register("a.k", run);
  <A extends Json[]>(id: string, run: (...args: A) => unknown) => ctx.commands.register(id, run);
  <A extends ServiceValue[]>(run: (file: Blob, ...args: A) => unknown) => ctx.commands.register("a.l", run);
  class Typed<Args extends ServiceValue[]> {
    constructor(run: (...args: Args) => unknown) {
      ctx.commands.register("a.m", run);
      ctx.commands.add({ id: "a.n", title: "N", run });
    }
  }
  new Typed((file: Blob) => file.size);
  // So can a choice between handlers of different lengths.
  const either = {} as ((note: Json) => void) | ((note: Json, more: Json) => void);
  ctx.commands.register("a.o", either);
  ctx.commands.add({ id: "a.p", title: "P", run: either });
  // Or between handlers of different types, as in a list of commands.
  const list = [
    { id: "a.s", title: "S", run: (at: Selection) => at.id },
    { id: "a.t", title: "T", run: (at: Selection[]) => at.length },
    { id: "a.u", title: "U", run: (file: Blob, name?: string) => [file.size, name] },
  ];
  for (const command of list) {
    ctx.commands.add(command);
    ctx.commands.add({ id: "a.v", title: "V", run: command.run });
    ctx.commands.register(command.id, command.run);
  }
  const wrong = {} as ((at: Selection) => void) | ((done: () => void) => void);
  // @ts-expect-error No caller can pass a function, also to one of several handlers.
  ctx.commands.register("a.wrong", wrong);
  // @ts-expect-error No caller can pass a function, also to one of several handlers.
  ctx.commands.add({ id: "a.w", title: "W", run: wrong });
  ctx.commands.register<[string]>("a.q", (name) => same<typeof name, string>(true));
  // @ts-expect-error No caller can pass a function, also beside something open.
  ctx.commands.register("a.wrong", (value: any, done: () => void) => done());
  // @ts-expect-error No caller can pass a function, also as one of several types.
  ctx.commands.add({ id: "a.r", title: "R", run: (done: Blob | (() => void)) => done });
}
`;
  const file = join(dir, "renderer.ts");
  await writeFile(file, source);
  const program = ts.createProgram([file], {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2023,
    lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
    types: [],
    strict: true,
    noEmit: true,
    noUncheckedSideEffectImports: true,
  });
  const problems = ts.getPreEmitDiagnostics(program).map((item) => {
    const at = item.file?.getLineAndCharacterOfPosition(item.start ?? 0).line;
    const line = item.file?.text.split("\n")[at ?? 0];
    return `${ts.flattenDiagnosticMessageText(item.messageText, "\n")}: ${line}`;
  });
  assert.deepEqual(problems, []);
});
