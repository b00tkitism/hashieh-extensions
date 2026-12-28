import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

import ts from "typescript";

import { buildCatalog, packagePlugin } from "../packages/cli/build.mjs";

// The showcase has to follow the SDK. This lists every public feature from the
// SDK's own types, and compares it with what the demos of examples/showcase
// claim and with what their code really calls.
const sdk = resolve(import.meta.dirname, "..");
const api = join(sdk, "packages/api");
const showcase = join(sdk, "examples/showcase");

/** The name of a member, from the declarations around it. */
function nameOf(declaration) {
  const parts = [];
  for (let node = declaration; node; node = node.parent) {
    if (ts.isPropertySignature(node) || ts.isPropertyDeclaration(node)) {
      parts.unshift(node.name.getText());
    } else if (ts.isMethodSignature(node) || ts.isMethodDeclaration(node)) {
      parts.unshift(node.name.getText() + (node === declaration ? "" : "()"));
    } else if (
      ts.isInterfaceDeclaration(node) ||
      ts.isClassDeclaration(node) ||
      ts.isTypeAliasDeclaration(node)
    ) {
      parts.unshift(node.name.text);
      break;
    }
  }
  return parts.join(".");
}

function load(apiDir, files) {
  const program = ts.createProgram(
    [join(apiDir, "index.d.ts"), join(apiDir, "worker.d.ts"), ...files],
    {
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: [],
      lib: ["lib.esnext.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      paths: {
        "@hashieh-ext/api": [join(apiDir, "index.d.ts")],
        "@hashieh-ext/api/worker": [join(apiDir, "worker.d.ts")],
      },
    },
  );
  const checker = program.getTypeChecker();
  const inApi = (node) => node.getSourceFile().fileName.startsWith(apiDir + "/");
  const resolveAlias = (symbol) =>
    symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol;
  return { program, checker, inApi, resolveAlias };
}

/** Every public feature of the SDK. */
function features(apiDir) {
  const { program, checker, inApi, resolveAlias } = load(apiDir, []);
  const found = new Set();
  const seen = new Set();
  function visit(type, depth) {
    if (!type || seen.has(type) || depth > 40) {
      return;
    }
    seen.add(type);
    type.aliasTypeArguments?.forEach((item) => visit(item, depth + 1));
    if (type.isUnionOrIntersection()) {
      type.types.forEach((item) => visit(item, depth + 1));
      return;
    }
    if (!(type.flags & ts.TypeFlags.Object)) {
      return;
    }
    for (const item of checker.getTypeArguments(type)) {
      visit(item, depth + 1);
    }
    for (const signature of type.getCallSignatures()) {
      visit(signature.getReturnType(), depth + 1);
      for (const parameter of signature.getParameters()) {
        visit(checker.getTypeOfSymbol(parameter), depth + 1);
      }
    }
    const own = type.symbol?.declarations?.[0];
    if (own && !inApi(own)) {
      return;
    }
    const members = checker
      .getPropertiesOfType(type)
      .filter((member) => member.declarations?.some(inApi));
    // A context, handle or host object has something to call, on itself or one
    // step further, as ctx.storage does; so has an error class. Plain data does
    // not, and its fields are not features of their own.
    const callable = (of) =>
      checker.getNonNullableType(checker.getTypeOfSymbol(of));
    const calls = (of) => callable(of).getCallSignatures().length > 0;
    const object =
      type.symbol?.flags & ts.SymbolFlags.Class ||
      members.some(
        (member) =>
          calls(member) ||
          callable(member)
            .getProperties()
            .some((inner) => inner.declarations?.some(inApi) && calls(inner)),
      );
    for (const member of members) {
      if (object) {
        found.add(nameOf(member.declarations.find(inApi)));
      }
      visit(checker.getTypeOfSymbol(member), depth + 1);
    }
  }
  const exported = checker.getExportsOfModule(
    checker.getSymbolAtLocation(
      program.getSourceFile(join(apiDir, "index.d.ts")),
    ),
  );
  const declared = (name) => {
    const symbol = exported.find((item) => item.name === name);
    assert(symbol, `The SDK no longer exports ${name}`);
    return checker.getDeclaredTypeOfSymbol(resolveAlias(symbol));
  };
  for (const name of [
    "PluginContext",
    "ConfigureHost",
    "PluginModule",
    "PluginError",
    "AIError",
  ]) {
    visit(declared(name), 0);
  }
  const values = (type) => (type.types ?? [type]).map((item) => item.value);
  for (const value of values(declared("Capability"))) {
    found.add(`capability ${value}`);
  }
  for (const value of values(declared("SlotName"))) {
    found.add(`slot ${value}`);
  }
  for (const value of values(declared("CommandMenu"))) {
    found.add(`menu ${value}`);
  }
  for (const value of values(declared("Surface"))) {
    found.add(`surface ${value}`);
  }
  const contributes = checker.getNonNullableType(
    checker.getTypeOfSymbol(declared("Manifest").getProperty("contributes")),
  );
  for (const member of contributes.getProperties()) {
    found.add(`contributes ${member.name}`);
  }
  for (const symbol of exported) {
    if (resolveAlias(symbol).flags & ts.SymbolFlags.Function) {
      found.add(`function ${symbol.name}`);
    }
  }
  found.add("function serveWorker");
  return found;
}

/** What each demo claims, and what its code really calls. */
async function demos(apiDir, dir) {
  const files = (await readdir(dir))
    .filter((name) => name.endsWith(".ts"))
    .map((name) => join(dir, name));
  const manifest = JSON.parse(
    await readFile(join(dir, "affine-plugin.json"), "utf8"),
  );
  const { program, checker, inApi, resolveAlias } = load(apiDir, files);
  const local = (node) => node.getSourceFile().fileName.startsWith(dir + "/");
  const result = [];

  function used(demo) {
    const members = new Set();
    const strings = new Set();
    const seen = new Set();
    const add = (symbol) => {
      for (const declaration of symbol?.declarations ?? []) {
        if (inApi(declaration)) {
          members.add(
            ts.isFunctionDeclaration(declaration)
              ? `function ${declaration.name.text}`
              : nameOf(declaration),
          );
        }
      }
    };
    const member = (type, name) => {
      if (!type) {
        return;
      }
      const whole = checker.getNonNullableType(type);
      add(checker.getPropertyOfType(whole, name));
      for (const part of whole.isUnion() ? whole.types : []) {
        add(checker.getPropertyOfType(part, name));
      }
    };
    function follow(node) {
      let symbol = ts.isShorthandPropertyAssignment(node.parent)
        ? checker.getShorthandAssignmentValueSymbol(node.parent)
        : checker.getSymbolAtLocation(node);
      if (!symbol) {
        return;
      }
      symbol = resolveAlias(symbol);
      for (const declaration of symbol.declarations ?? []) {
        if (inApi(declaration) && ts.isFunctionDeclaration(declaration)) {
          add(symbol);
        } else if (
          local(declaration) &&
          !seen.has(declaration) &&
          (ts.isFunctionDeclaration(declaration) ||
            ts.isVariableDeclaration(declaration) ||
            ts.isClassDeclaration(declaration))
        ) {
          seen.add(declaration);
          walk(declaration);
        }
      }
    }
    function walk(node) {
      if (ts.isTypeNode(node)) {
        return;
      }
      if (ts.isPropertyAccessExpression(node)) {
        add(checker.getSymbolAtLocation(node.name));
      } else if (
        ts.isElementAccessExpression(node) &&
        ts.isStringLiteralLike(node.argumentExpression)
      ) {
        member(
          checker.getTypeAtLocation(node.expression),
          node.argumentExpression.text,
        );
      } else if (ts.isObjectLiteralExpression(node)) {
        const context = checker.getContextualType(node);
        for (const property of node.properties) {
          const name = property.name?.getText().replace(/^["']|["']$/g, "");
          if (name) {
            member(context, name);
          }
        }
      } else if (ts.isObjectBindingPattern(node)) {
        const type = checker.getTypeAtLocation(node);
        for (const element of node.elements) {
          member(type, (element.propertyName ?? element.name).getText());
        }
      } else if (ts.isStringLiteralLike(node)) {
        strings.add(node.text);
      } else if (ts.isIdentifier(node)) {
        follow(node);
      }
      ts.forEachChild(node, walk);
    }
    for (const property of demo.properties) {
      // The claim itself is not a use.
      if (property.name?.getText() !== "covers") {
        walk(property);
      }
    }
    return { members, strings };
  }

  let serves = false;
  const calls = (node) => {
    serves ||=
      ts.isCallExpression(node) &&
      node.expression.getText() === "serveWorker";
    ts.forEachChild(node, calls);
  };
  const worker = program.getSourceFile(join(dir, "worker.ts"));
  if (worker) {
    calls(worker);
  }

  // What the manifest declares counts for a demo that names it.
  function declared(name, { members, strings }) {
    const [kind, value] = name.split(" ");
    const contributes = manifest.contributes ?? {};
    const commands = contributes.commands ?? [];
    const names = (ids) => ids.some((id) => strings.has(id));
    if (kind === "capability") {
      return (
        strings.has(value) &&
        [
          ...(manifest.capabilities ?? []),
          ...(manifest.optionalCapabilities ?? []),
        ].includes(value)
      );
    }
    // worker.ts answers, and the demo starts it.
    if (name === "function serveWorker") {
      return serves && strings.has("dist/worker.js");
    }
    if (kind === "slot") {
      return (
        (members.has("Slots.register") && strings.has(value)) ||
        names(
          (contributes.slots ?? [])
            .filter((item) => item.slot === value)
            .map((item) => item.id),
        )
      );
    }
    if (kind === "menu") {
      return names(
        commands
          .filter((item) => item.menus?.includes(value))
          .map((item) => item.id),
      );
    }
    if (kind === "surface") {
      // Commands added while running name their surfaces in the code.
      return (
        (members.has("Command.editor.surfaces") && strings.has(value)) ||
        names(
          commands
            .filter((item) => item.editor?.surfaces.includes(value))
            .map((item) => item.id),
        )
      );
    }
    if (kind === "contributes") {
      const items = contributes[value];
      if (value === "settings") {
        return Boolean(items) && members.has("Settings.get");
      }
      return names((items ?? []).map((item) => item.id ?? item));
    }
    return false;
  }

  const renderer = program.getSourceFile(join(dir, "renderer.ts"));
  const moduleExports = new Set(
    checker
      .getExportsOfModule(checker.getSymbolAtLocation(renderer))
      .map((symbol) => symbol.name),
  );

  for (const file of files) {
    const source = program.getSourceFile(file);
    const visit = (node) => {
      if (ts.isObjectLiteralExpression(node)) {
        const field = (name) =>
          node.properties.find((item) => item.name?.getText() === name);
        const covers = field("covers")?.initializer;
        if (covers && field("id") && field("run")) {
          assert(
            ts.isArrayLiteralExpression(covers) &&
              covers.elements.every(ts.isStringLiteralLike),
            `${file}: write "covers" as a list of quoted names`,
          );
          const uses = used(node);
          result.push({
            id: field("id").initializer.text,
            file,
            covers: covers.elements.map((item) => item.text),
            uses: (name) =>
              uses.members.has(name) ||
              declared(name, uses) ||
              (name.startsWith("PluginModule.") &&
                moduleExports.has(name.slice("PluginModule.".length))),
          });
          return;
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return result;
}

async function exceptions(dir) {
  const source = await readFile(join(dir, "exceptions.ts"), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext },
  }).outputText;
  const url = "data:text/javascript," + encodeURIComponent(code);
  return (await import(url)).exceptions;
}

async function check(apiDir, dir = showcase) {
  const all = features(apiDir);
  const list = await demos(apiDir, dir);
  const excused = await exceptions(dir);
  const covered = new Set(list.flatMap((demo) => demo.covers));
  return {
    all,
    demos: list,
    excused,
    missing: [...all]
      .filter((name) => !covered.has(name) && !excused[name])
      .sort(),
    unknown: [...covered, ...Object.keys(excused)].filter(
      (name) => !all.has(name),
    ),
    unused: list.flatMap((demo) =>
      demo.covers
        .filter((name) => all.has(name) && !demo.uses(name))
        .map((name) => `${demo.id}: ${name}`),
    ),
  };
}

let current;
const report = () => (current ??= check(api));

test("every public SDK feature has a demo in the showcase", async (t) => {
  const { all, demos, excused, missing, unknown } = await report();
  t.diagnostic(
    `${all.size} features, ${all.size - missing.length - Object.keys(excused).length} shown by ${demos.length} demos, ${Object.keys(excused).length} exceptions`,
  );
  assert.deepEqual(
    missing,
    [],
    `No demo covers ${missing.length} SDK feature(s). Add a demo to the area file in examples/showcase that fits (see docs/showcase.md):\n  ${missing.join("\n  ")}`,
  );
  assert.deepEqual(unknown, [], "Claimed, but the SDK does not have it");
  for (const reason of Object.values(excused)) {
    assert(reason.length > 20, "An exception needs a reason in plain words");
  }
});

test("a demo really uses what it claims to cover", async () => {
  const { demos, unused } = await report();
  assert.deepEqual(unused, [], "Claimed, but not called by the demo's code");
  const ids = demos.map((demo) => demo.id);
  assert.equal(new Set(ids).size, ids.length, "Two demos share an id");
});

test("a new SDK member without a demo fails the check by name", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "showcase-api-"));
  t.after(() => rm(root, { recursive: true }));
  await cp(api, root, { recursive: true });
  const file = join(root, "types/storage.d.ts");
  const source = await readFile(file, "utf8");
  const changed = source.replace(
    "export interface Settings {",
    "export interface Settings {\n  madeUpMember(): void;",
  );
  assert.notEqual(changed, source);
  await writeFile(file, changed);
  const { missing } = await check(root);
  assert(missing.includes("Settings.madeUpMember"), missing.join(", "));
});

test("the catalog offers the showcase only when asked", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "showcase-market-"));
  t.after(() => rm(root, { recursive: true }));
  // The build reads and writes below its folder. Give it one of its own.
  for (const name of ["addons", "marketplace", "without"]) {
    await mkdir(join(root, name));
  }
  for (const name of ["examples", "node_modules"]) {
    await symlink(join(sdk, name), join(root, name));
  }
  // One plugin that the catalog has anyway.
  await buildCatalog(join(root, "catalog"), async (out) => [
    await packagePlugin(join(sdk, "examples/live-counter"), out),
  ]);
  const files = async (dir, prefix = "") => {
    const out = new Map();
    for (const item of await readdir(join(dir, prefix), {
      withFileTypes: true,
    })) {
      const name = join(prefix, item.name);
      if (item.isDirectory()) {
        for (const entry of await files(dir, name)) {
          out.set(...entry);
        }
      } else {
        out.set(name, await readFile(join(dir, name), "base64"));
      }
    }
    return out;
  };
  const build = async (env) => {
    const out = join(root, "marketplace/catalog");
    await rm(out, { recursive: true, force: true });
    await promisify(execFile)(
      process.execPath,
      [join(sdk, "marketplace/build.mjs")],
      { cwd: root, env: { ...process.env, BA_SHOWCASE: "", ...env } },
    );
    return files(out);
  };
  const plain = await build({});
  const again = await build({ BA_SHOWCASE: "0" });
  assert.deepEqual(again, plain);
  const offered = await build({ BA_SHOWCASE: "1" });
  const ids = (map) =>
    JSON.parse(Buffer.from(map.get("index.json"), "base64")).map((e) => e.id);
  assert(!ids(plain).includes("org.affine.showcase"));
  assert.deepEqual(ids(offered), [...ids(plain), "org.affine.showcase"]);
  for (const [name, bytes] of plain) {
    if (name !== "index.json") {
      assert.equal(offered.get(name), bytes, name);
    }
  }
});

// The file is saved, and the plugin says that it failed, if a time limit ends
// while the user still looks for a folder.
test("no plugin or demo puts a time limit on a dialog", async () => {
  const dialogs = /\.files\.(save|share|pick|pickDirectory|openForWrite)$/;
  // Nobody answers this one. Its comment says so.
  const known = ["examples/showcase/area-network.ts"];
  const limited = [];
  for (const folder of ["examples", "plugins", "addons", "shared"]) {
    for (const name of await readdir(join(sdk, folder), { recursive: true })) {
      const path = `${folder}/${name}`;
      if (!/\.tsx?$/.test(name) || /(^|\/)(dist|node_modules)\//.test(name)) {
        continue;
      }
      const text = await readFile(join(sdk, path), "utf8");
      const source = ts.createSourceFile(path, text, ts.ScriptTarget.ESNext, true);
      const waiting = new Set();
      (function names(node) {
        if (
          ts.isVariableDeclaration(node) &&
          node.initializer?.getText().includes("AbortSignal.timeout")
        ) {
          waiting.add(node.name.getText());
        }
        node.forEachChild(names);
      })(source);
      (function calls(node) {
        if (ts.isCallExpression(node)) {
          const callee = node.expression.getText();
          const given = node.arguments.map((item) => item.getText()).join();
          const isLimited =
            given.includes("AbortSignal.timeout") ||
            [...waiting].some((name) => new RegExp(`\\b${name}\\b`).test(given));
          if (
            isLimited &&
            (dialogs.test(callee) || callee.endsWith(".auth.authorize"))
          ) {
            limited.push(path);
          }
        }
        node.forEachChild(calls);
      })(source);
    }
  }
  assert.deepEqual(limited, known);
});
