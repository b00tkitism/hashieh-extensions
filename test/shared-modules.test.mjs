import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { compile } from "../packages/cli/build.mjs";
import { limits } from "../packages/cli/catalog.mjs";
import {
  checkHostModules,
  resolveShared,
  sharedModules,
} from "../packages/cli/shared-modules.mjs";

const modulesOf = (code) =>
  [...code.matchAll(/__AFFINE_EXT__\.modules(?:\.(\w+)|\["([^"]+)"\])/g)]
    .map(([, name, quoted]) => name ?? quoted)
    .sort();
const hostVersions = Object.freeze(
  Object.fromEntries(
    Object.entries(sharedModules).map(([name, range]) => [
      name,
      range === "*" ? "0.27.5" : range.slice(1),
    ]),
  ),
);

async function plugin(t, source, changes = {}, file = "renderer.ts") {
  const dir = await mkdtemp(join(tmpdir(), "affine-shared-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(
    join(dir, "affine-plugin.json"),
    JSON.stringify({
      id: "org.example.shared",
      name: "Shared modules",
      version: "1.0.0",
      sdkVersion: "1.0.0",
      tier: "stable",
      main: "dist/renderer.js",
      platforms: ["web"],
      ...changes,
    }),
  );
  await writeFile(join(dir, file), source);
  return {
    dir,
    install: async (name, version, code = "export default 1;", at = dir) => {
      const root = join(at, "node_modules", name);
      await mkdir(root, { recursive: true });
      await writeFile(
        join(root, "package.json"),
        JSON.stringify({ name, version, type: "module", main: "index.js" }),
      );
      await writeFile(join(root, "index.js"), code);
      return root;
    },
    build: async () => {
      await compile(dir);
      return readFile(join(dir, "dist/renderer.js"), "utf8");
    },
  };
}

test("portals, decorators and directives come from the host", async (t) => {
  const { dir, build } = await plugin(
    t,
    `
import { createPortal, flushSync } from "react-dom";
import { c } from "react/compiler-runtime";
import { LitElement, html } from "lit";
import { html as plain } from "lit-html";
import { html as copy } from "lit/html.js";
import { ReactiveElement } from "@lit/reactive-element";
import { LitElement as Base } from "lit-element";
import { customElement } from "lit/decorators.js";
import { property } from "lit/decorators/property.js";
import { state } from "@lit/reactive-element/decorators/state.js";
import { repeat } from "lit/directives/repeat.js";
import { repeat as same } from "lit-html/directives/repeat.js";
import { directive } from "lit-html/directive.js";
export const activate = () => ({
  createPortal, flushSync, c, LitElement, html, plain, copy, ReactiveElement,
  Base, customElement, property, state, repeat, same, directive,
});
`,
  );
  const code = await build();
  const lit = { LitElement: class {}, ReactiveElement: class {}, html() {} };
  const decorators = { customElement() {}, property() {}, state() {} };
  const repeat = () => {};
  const modules = {
    react: {},
    "react-dom": { createPortal() {}, flushSync() {} },
    "react/compiler-runtime": { c() {} },
    lit,
    "lit/decorators.js": decorators,
    "lit/directive.js": { directive() {} },
    "lit/directives/repeat.js": { repeat },
  };
  assert.deepEqual(
    modulesOf(code),
    Object.keys(modules)
      .filter((name) => name !== "react")
      .sort(),
  );
  globalThis.__AFFINE_EXT__ = { modules };
  t.after(() => delete globalThis.__AFFINE_EXT__);
  const loaded = await import(join(dir, "dist/renderer.js"));
  assert.deepEqual(loaded.activate(), {
    ...modules["react-dom"],
    ...modules["react/compiler-runtime"],
    ...lit,
    plain: lit.html,
    copy: lit.html,
    Base: lit.LitElement,
    ...decorators,
    repeat,
    same: repeat,
    ...modules["lit/directive.js"],
  });
});

test("every Lit name maps to an entry that has its exports", async () => {
  // The host table has the canonical entries. An alias must not lose a member.
  for (const path of [
    "lit-html",
    "lit-html/is-server.js",
    "lit-html/static.js",
    "lit-html/directive.js",
    "lit-html/async-directive.js",
    "lit-html/directives/class-map.js",
    "lit-element",
    "lit-element/lit-element.js",
    "lit-element/decorators.js",
    "lit/html.js",
    "lit/decorators/query.js",
    "@lit/reactive-element",
    "@lit/reactive-element/css-tag.js",
    "@lit/reactive-element/decorators/custom-element.js",
  ]) {
    const { path: module } = resolveShared(path, {
      tier: "stable",
      resolveDir: resolve("."),
    });
    assert(Object.hasOwn(sharedModules, module), path);
    const [alias, entry] = await Promise.all([import(path), import(module)]);
    for (const [name, value] of Object.entries(alias)) {
      if (name !== "default") {
        assert.equal(entry[name], value, `${path}: ${name}`);
      }
    }
  }
});

test("published React component libraries build without a second React", async (t) => {
  const { dir, build } = await plugin(
    t,
    `
import * as Popover from "@radix-ui/react-popover";
import { useFloating } from "@floating-ui/react-dom";
export const activate = () => [useFloating, <Popover.Root />];
`,
    {},
    "renderer.tsx",
  );
  await mkdir(join(dir, "node_modules"));
  for (const name of ["@radix-ui", "@floating-ui"]) {
    await symlink(
      resolve("node_modules", name),
      join(dir, "node_modules", name),
    );
  }
  const code = await build();
  assert.deepEqual(
    [...new Set(modulesOf(code))],
    ["react", "react-dom", "react/jsx-runtime"],
  );
  assert(!code.includes("__SECRET_INTERNALS"));
  assert(!code.includes("__CLIENT_INTERNALS"));
});

test("an unsupported entry names what a plugin can import", async (t) => {
  const { build } = await plugin(
    t,
    `import { renderToString } from "react-dom/server"; export { renderToString };`,
  );
  await assert.rejects(build(), (error) => {
    assert.match(error.message, /Unlisted shared module: react-dom\/server/);
    for (const text of [
      "react-dom/client",
      "lit/directives/repeat.js",
      "docs/shared-modules.md",
    ]) {
      assert(error.message.includes(text), text);
    }
    assert(!error.message.includes("@blocksuite"), "Not in the stable tier");
    return true;
  });
  const options = { tier: "internals", resolveDir: tmpdir() };
  assert.throws(
    () => resolveShared("@blocksuite/affine/blocks/note", options),
    /@blocksuite\/affine\/std\/gfx/,
  );
  // Not exported by lit/decorators.js, so it cannot be read from there.
  assert.throws(
    () => resolveShared("@lit/reactive-element/decorators/base.js", options),
    /Unlisted/,
  );
});

test("a different major version of a shared library stops the build", async (t) => {
  const { install, build } = await plugin(
    t,
    `import { z } from "zod"; export const activate = () => z.string();`,
  );
  await install("zod", "4.1.12");
  await assert.rejects(
    build(),
    /zod 4\.1\.12 is installed, but the app runs zod \^3\.25\.76.*zod\/v4/s,
  );
  await install("zod", "3.25.0");
  assert.deepEqual(modulesOf(await build()), ["zod"]);

  const other = await plugin(
    t,
    `import { Doc } from "yjs"; export const activate = () => Doc;`,
  );
  await other.install("yjs", "14.0.0");
  await assert.rejects(other.build(), /yjs 14\.0\.0.*cannot bring its own/s);
});

test("a plugin and its dependencies can bundle Zod 4", async (t) => {
  const { dir, install, build } = await plugin(
    t,
    `
import { z } from "zod/v4";
import { schema } from "uses-zod";
export const activate = () => [z, schema];
`,
  );
  const zod = await install("zod", "4.1.12");
  await writeFile(
    join(zod, "package.json"),
    JSON.stringify({
      name: "zod",
      version: "4.1.12",
      type: "module",
      exports: { ".": "./index.js", "./v4": "./v4.js" },
    }),
  );
  await writeFile(join(zod, "v4.js"), `export const z = "author copy";`);
  const library = await install(
    "uses-zod",
    "1.0.0",
    `import { z } from "zod"; export const schema = z;`,
  );
  await install("zod", "4.0.0", `export const z = "library copy";`, library);
  assert.deepEqual(modulesOf(await build()), []);
  const loaded = await import(join(dir, "dist/renderer.js"));
  assert.deepEqual(loaded.activate(), ["author copy", "library copy"]);
});

test("zod/v3 is the shared Zod, also when Zod 4 is installed", async (t) => {
  const { dir, install, build } = await plugin(
    t,
    `
import { z, ZodError } from "uses-zod";
import { ZodError as Same } from "zod/v3";
export const activate = () => {
  const { error } = z.string().safeParse(1);
  return [error instanceof ZodError, error instanceof Same];
};
`,
  );
  await install("uses-zod", "1.0.0", `export * from "zod";`);
  const actual = { ...(await import("zod")) };
  assert.equal(actual.ZodError, (await import("zod/v3")).ZodError);
  globalThis.__AFFINE_EXT__ = { modules: { zod: actual } };
  t.after(() => delete globalThis.__AFFINE_EXT__);
  await install("zod", "3.25.76");
  assert.deepEqual([...new Set(modulesOf(await build()))], ["zod"]);
  const loaded = await import(join(dir, "dist/renderer.js"));
  assert.deepEqual(loaded.activate(), [true, true]);

  await install("zod", "4.1.12");
  await writeFile(
    join(dir, "renderer.ts"),
    `import { z } from "zod/v3"; export const activate = () => z.string();`,
  );
  assert.deepEqual(modulesOf(await build()), ["zod"]);
});

test("a newer minor version builds with one warning", async (t) => {
  const { install, build } = await plugin(
    t,
    `
import { html } from "lit";
import { map } from "lit/directives/map.js";
export const activate = () => [html, map];
`,
  );
  const warn = t.mock.method(console, "warn", () => {});
  await install("lit", "3.3.9");
  await build();
  assert.equal(warn.mock.callCount(), 0);
  await install("lit", "3.9.0");
  await build();
  assert.equal(warn.mock.callCount(), 1);
  assert.match(
    warn.mock.calls[0].arguments[0],
    /lit 3\.9\.0 is installed, but SDK 1\.0\.0 promises only lit 3\.3\.0/,
  );
});

test("a worker keeps its own copies", async (t) => {
  const { dir, install, build } = await plugin(t, "export const activate = 1;");
  await install("zod", "4.1.12", `export const z = "worker copy";`);
  await writeFile(
    join(dir, "worker.ts"),
    `import { z } from "zod"; postMessage(z);`,
  );
  await build();
  assert.match(
    await readFile(join(dir, "dist/worker.js"), "utf8"),
    /worker copy/,
  );
});

test("a host outside the promised versions fails the upgrade check", () => {
  assert.deepEqual(checkHostModules(hostVersions), []);
  assert.deepEqual(checkHostModules({ ...hostVersions, zod: "3.99.0" }), []);
  const check = (changes) =>
    checkHostModules({ ...hostVersions, ...changes }).join("\n");
  assert.match(check({ zod: "4.0.0" }), /zod 4\.0\.0.*new SDK version/);
  assert.match(check({ lit: "3.2.0" }), /lit 3\.2\.0/);
  assert.match(check({ "react-dom": undefined }), /react-dom is missing/);
  assert.match(check({ vue: "3.0.0" }), /vue is missing in the SDK/);
});

test("the upgrade command stops at a new major version of a shared library", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "affine-fork-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const frontend = join(root, "packages/frontend");
  const host = join(frontend, "plugin-host/src");
  await mkdir(host, { recursive: true });
  await mkdir(join(frontend, "core"));
  await writeFile(join(frontend, "core/package.json"), '{"version":"0.28.0"}');
  const constant = (name, value) =>
    `export const ${name} = ${JSON.stringify(value)};`;
  await writeFile(join(host, "limits.ts"), constant("limits", limits));
  const check = async (changes) => {
    // Node caches a module by its path, so every run is a new process.
    await writeFile(
      join(host, "module-versions.ts"),
      `${constant("versions", { ...hostVersions, ...changes })}
export const moduleVersions = () => versions;`,
    );
    const script = resolve("scripts/check-upgrade.mjs");
    return spawnSync(process.execPath, [script, root], { encoding: "utf8" })
      .stderr;
  };
  assert.match(await check({}), /Missing plugin SDK contract/);
  assert.match(
    await check({ react: "20.0.0" }),
    /The host runs react 20\.0\.0, but SDK 1\.0\.0 promises \^19\.2\.0/,
  );
  const react = join(frontend, "plugin-host/node_modules/react");
  await mkdir(react, { recursive: true });
  await writeFile(join(react, "package.json"), '{"version":"20.0.0"}');
  assert.match(
    await check({}),
    /installs react 20\.0\.0, but module-versions\.ts says 19\.2\.0/,
  );
});

test("the API package and the guide list the same versions", async () => {
  const { peerDependencies: peers, peerDependenciesMeta: meta } = JSON.parse(
    await readFile("packages/api/package.json", "utf8"),
  );
  for (const [name, range] of Object.entries(peers)) {
    assert.equal(range, sharedModules[name], name);
    assert.equal(meta[name].optional, true, name);
  }
  // Peers would refuse Zod 4 for a worker, where it is fine.
  const guide = await readFile("docs/shared-modules.md", "utf8");
  for (const [name, range] of Object.entries(sharedModules)) {
    const listed = name.startsWith("lit/directives/")
      ? name.slice("lit/directives/".length, -".js".length)
      : name;
    assert(guide.includes(`\`${listed}\``), `${name} is not in the guide`);
    if (range !== "*") {
      assert(guide.includes(`\`${range}\``), `${range} is not in the guide`);
    }
  }
});
