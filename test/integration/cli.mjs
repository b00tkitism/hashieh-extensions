// Create two plugins with the packed command-line tools, as an outside author
// would, and load their catalogs with the host from the checkout.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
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
import { pathToFileURL } from "node:url";
import { IDBFactory } from "fake-indexeddb";

const sdk = resolve(import.meta.dirname, "../..");
const tests = resolve(
  process.argv[2] ?? "../affine",
  "packages/frontend/plugin-host/test",
);
const host = (file) => import(pathToFileURL(join(tests, file)));
const { createHost, memory } = await host("host-fixture.mjs");
const { loadModule } = await host("load-module.mjs");
const root = await mkdtemp(join(tmpdir(), "affine-cli-author-"));
const run = (cwd, command, ...args) =>
  execFileSync(command, args, { cwd, encoding: "utf8", timeout: 120_000 });
const provider = "org.example.greeter";
const consumer = "org.example.visitor";

/** Read a catalog folder through the host, then run its plugins. */
async function load(folder) {
  const base = "https://author.example.test/plugins/";
  const { discover } = await loadModule("../src/catalog.ts", {
    localStorage: memory(),
    indexedDB: new IDBFactory(),
    fetch: async (url) => {
      const { pathname } = new URL(url);
      const file = join(folder, pathname.replace("/plugins/", ""));
      return new Response(await readFile(file));
    },
  });
  const errors = [];
  const sources = await discover(base, errors);
  assert.deepEqual(errors, []);
  for (const source of sources) {
    // Compare every file with the catalog, as an installation does.
    await source.verifyFiles();
    Object.assign(source, {
      enabled: true,
      installed: true,
      // Node cannot import the host's blob URL. These are the same bytes.
      load: () =>
        import(
          pathToFileURL(join(folder, source.manifest.id, source.manifest.main))
            .href
        ),
    });
  }
  const runtime = createHost();
  await runtime.load(sources);
  await runtime.start();
  assert.deepEqual(runtime.errors, []);
  for (const [id, { status, reason }] of runtime.entries) {
    assert.equal(status, "active", `${id}: ${reason}`);
  }
  return runtime.entries;
}

try {
  const modules = join(root, "node_modules");
  await mkdir(join(modules, ".bin"), { recursive: true });
  await mkdir(join(modules, "@hashieh-ext"));
  const [{ filename }] = JSON.parse(
    run(
      join(sdk, "packages/cli"),
      "npm",
      "pack",
      "--offline",
      "--ignore-scripts",
      "--json",
      "--pack-destination",
      root,
    ),
  );
  const tool = join(modules, "create-hashieh-plugin");
  await mkdir(tool);
  run(root, "tar", "-xzf", filename, "-C", tool, "--strip-components=1");
  const { bin, dependencies } = JSON.parse(
    await readFile(join(tool, "package.json")),
  );
  for (const [name, file] of Object.entries(bin)) {
    await symlink(join(tool, file), join(modules, ".bin", name));
  }
  for (const name of [...Object.keys(dependencies), "typescript"]) {
    await symlink(join(sdk, "node_modules", name), join(modules, name));
  }
  // A new plugin asks for these itself; here nothing is installed.
  await mkdir(join(modules, "@types"));
  await symlink(
    join(sdk, "node_modules/@types/node"),
    join(modules, "@types/node"),
  );
  await symlink(
    join(sdk, "node_modules/typescript/bin/tsc"),
    join(modules, ".bin/tsc"),
  );
  await symlink(join(sdk, "packages/api"), join(modules, "@hashieh-ext/api"));
  await symlink(
    join(sdk, "packages/test-kit"),
    join(modules, "@hashieh-ext/test-kit"),
  );

  const scripts =
    (dir) =>
    (name, ...args) =>
      run(dir, "npm", "run", "--silent", name, "--", ...args);
  async function create(id, renderer, manifest = {}) {
    const dir = join(root, id.split(".").at(-1));
    run(root, join(modules, ".bin/create-hashieh-plugin"), id, dir);
    const file = join(dir, "affine-plugin.json");
    await writeFile(
      file,
      JSON.stringify({
        ...JSON.parse(await readFile(file)),
        activation: ["onStartup"],
        contributes: {},
        ...manifest,
      }),
    );
    await writeFile(join(dir, "renderer.ts"), renderer);
    return dir;
  }
  const greeter = await create(
    provider,
    'export const activate = () => ({ greet: (name: string) => "Hello " + name });',
  );
  await writeFile(
    join(greeter, "exports.d.ts"),
    "export type Greeter = { greet(name: string): string };\n",
  );
  const author = scripts(greeter);
  author("typecheck");
  author("doctor");
  author("pack");
  author("release");
  const alone = await load(join(greeter, "release"));
  assert.deepEqual([...alone.keys()], [provider]);
  console.log("release: the host loads the catalog of a new plugin");

  const visitor = await create(
    consumer,
    `import type { PluginContext } from "@hashieh-ext/api";
import type { Greeter } from "./types/${provider}";
export const activate = (ctx: PluginContext) => {
  const { greet } = ctx.plugins.exports<Greeter>("${provider}");
  return { text: greet("visitor") };
};`,
    { dependencies: { [provider]: "^1.0.0" } },
  );
  const zip = join(greeter, "catalog", provider + ".zip");
  run(visitor, join(modules, ".bin/hashieh-plugin"), "types", zip);
  scripts(visitor)("typecheck");
  scripts(visitor)("doctor", "--with", zip);
  assert.throws(
    () => scripts(visitor)("dev"),
    ({ stderr }) => stderr.includes(`requires ${provider}@^1.0.0; missing`),
  );
  const dev = spawn(
    process.execPath,
    [join(modules, ".bin/hashieh-plugin"), "dev", "--with", zip],
    { cwd: visitor, stdio: ["ignore", "pipe", "inherit"] },
  );
  const [message] = await once(dev.stdout, "data");
  dev.kill();
  await once(dev, "close");
  assert.match(String(message), /Rebuilt org\.example\.visitor with/);
  const both = await load(join(visitor, ".hashieh-dev"));
  assert.deepEqual([...both.keys()].sort(), [provider, consumer]);
  assert.equal(both.get(consumer).exports.text, "Hello visitor");
  console.log("dev --with: both plugins are active, and one calls the other");
} finally {
  await rm(root, { recursive: true, force: true });
}
