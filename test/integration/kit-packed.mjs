import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const sdk = resolve(import.meta.dirname, "../..");
const checkout = resolve(process.argv[2] ?? "../affine");
const root = await mkdtemp(join(tmpdir(), "affine-tool-author-"));
const packages = join(root, "packages");
const author = join(root, "author");
const require = createRequire(join(sdk, "package.json"));
const run = (cwd, command, args) =>
  execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    timeout: 120_000,
    env: { ...process.env, npm_config_update_notifier: "false" },
  });
try {
  await mkdir(packages);
  await mkdir(author);
  const tarballs = new Map();
  // As a release packs it: with the host of the checkout inside.
  const kit = join(root, "test-kit");
  await cp(join(sdk, "packages/test-kit"), kit, {
    recursive: true,
    filter: (path) => !path.endsWith("dist"),
  });
  const host = JSON.parse(
    run(checkout, process.execPath, [
      join(checkout, "tools/extensions/bundle-test-host.mjs"),
      join(kit, "dist"),
    ]),
  );
  const folders = [
    ["api", join(sdk, "packages/api")],
    ["cli", join(sdk, "packages/cli")],
    ["test-kit", kit],
  ];
  for (const [name, folder] of folders) {
    const [packed] = JSON.parse(
      run(folder, "npm", ["pack", "--json", "--pack-destination", packages]),
    );
    if (name === "test-kit") {
      for (const path of ["index.mjs", "index.d.ts", "timeline.mjs", "browser.mjs", "browser.d.ts", "runtime.mjs", "dist/host.cjs", "dist/platform.cjs", "dist/undo.cjs", "dist/isolated-program.js", "dist/host.json"]) {
        assert(packed.files.some((file) => file.path === path), path);
      }
    }
    tarballs.set(name, join(packages, packed.filename));
  }
  await writeFile(
    join(author, "package.json"),
    JSON.stringify({
      name: "standalone-tool-author",
      private: true,
      type: "module",
      dependencies: {
        ...Object.fromEntries(
          [...tarballs].map(([name, path]) => [
            name === "cli" ? "create-hashieh-plugin" : "@hashieh-ext/" + name,
            "file:" + path,
          ]),
        ),
        // For dom: true. The checkout's copy, so that no registry is needed.
        "happy-dom": "file:" + join(checkout, "node_modules/happy-dom"),
        "@types/node": "file:" + join(checkout, "node_modules/@types/node"),
      },
    }),
  );
  process.stdout.write(
    run(author, "npm", [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      ...(process.argv.includes("--offline") ? ["--offline"] : []),
    ]),
  );
  const checks = [
    "kit-tools.mjs",
    "kit-http.mjs",
    "kit-simulators.mjs",
    "kit-scenarios.mjs",
    "kit-device.mjs",
    "kit-workers.mjs",
    "kit-assistant.mjs",
    "kit-mount.mjs",
    "kit-activation.mjs",
    "kit-ui.mjs",
    "kit-undo.mjs",
  ];
  for (const name of checks) {
    await copyFile(join(sdk, "test/integration", name), join(author, name));
  }
  await copyFile(
    join(sdk, "test/integration/kit-keys.mjs"),
    join(author, "kit-keys.mjs"),
  );
  await writeFile(
    join(author, "types.ts"),
    `
import { createAI, createHTTP, createTimeline, createWorkspace, type TestDelivery, type TestTool, type TestReview } from '@hashieh-ext/test-kit';
import type { AIEditPlan, Json } from '@hashieh-ext/api';
export async function author(checkout: string, plan: AIEditPlan, input: Json) {
  const http = createHTTP();
  http.enqueue({ url: 'https://api.example.org/', method: 'GET', status: 429, headers: { 'retry-after': '1' }, body: { ok: false }, wait: Promise.resolve() });
  const workspace = await createWorkspace({ checkout, ai: createAI(), http });
  const editor = await workspace.editor('Author', { account: 'one', platform: 'web', unsupported: ['shared-text'] });
  const timeline = createTimeline({ now: 1 });
  const job = timeline.schedule('save', { at: 2, every: 10, retryDelays: [1], missed: 'latest' },
    async ({ signal, key }) => { if (!signal.aborted) editor.context.storage.user.set(key, editor.account); });
  timeline.sleep(2);
  timeline.setTime(timeline.now + timeline.elapsed);
  const [event]: readonly TestDelivery[] = await timeline.advance();
  await timeline.duplicate(event);
  await workspace.sync({ copies: 2 });
  job.dispose();
  timeline.dispose();
  editor.permissions.answer(true); editor.permissions.set('net:api.example.org', false);
  editor.permissions.set('storage', false, 'org.example.consumer');
  const calls: string[] = http.calls.map(({ url }) => url).concat(editor.permissions.asked);
  if (calls.length) return plan;
  const tool: TestTool | undefined = editor.tools.list()[0];
  if (!tool) return plan;
  const result = await editor.tools.invoke(tool, input, { requestId: 'explicit-id', signal: new AbortController().signal });
  if (result && typeof result === 'object' && !Array.isArray(result) && typeof result.proposalId === 'string') {
    const review: TestReview | undefined = editor.tools.review(result.proposalId);
    await review?.approve();
    review?.state();
  }
  editor.tools.invalidate(); editor.tools.cancel(); editor.undo(); editor.redo();
  editor.setReadable(false); workspace.dispose();
  return plan;
}
`,
  );
  run(author, process.execPath, [
    require.resolve("typescript/bin/tsc"),
    "--noEmit",
    "--strict",
    "--target",
    "ES2023",
    "--module",
    "NodeNext",
    "--moduleResolution",
    "NodeNext",
    "--lib",
    "ES2023,DOM",
    "types.ts",
  ]);
  // The host in the package is the one of the release.
  const installed = join(author, "node_modules/@hashieh-ext/test-kit");
  for (const [file, hash] of Object.entries(host.sha256)) {
    const bytes = await readFile(join(installed, "dist", file));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), hash, file);
  }
  // The README example, and the simulators, without any checkout.
  const readme = await readFile(join(installed, "README.md"), "utf8");
  await writeFile(join(author, "example.test.mjs"), /```js\n([\s\S]*?)```/.exec(readme)[1]);
  for (const name of ["example.test.mjs", ...checks]) {
    process.stdout.write(run(author, process.execPath, [join(author, name), "-"]));
  }
  // What create-hashieh-plugin makes passes its own tests, without a checkout.
  run(author, join(author, "node_modules/.bin/create-hashieh-plugin"), [
    "org.example.hello",
    "hello",
  ]);
  const scaffold = join(author, "hello");
  process.stdout.write(run(scaffold, "npm", ["test"]));
  for (const config of ["tsconfig.json", "tsconfig.test.json"]) {
    run(scaffold, process.execPath, [require.resolve("typescript/bin/tsc"), "-p", config]);
  }
  // Two authors who share nothing but a package: one publishes a plugin with
  // services, the other depends on it.
  const provider = "org.example.greeter";
  const consumer = "org.example.visitor";
  const bins = join(author, "node_modules/.bin");
  const tsc = (folder, config = "tsconfig.json") =>
    run(folder, process.execPath, [require.resolve("typescript/bin/tsc"), "-p", config]);
  async function plugin(id, renderer, manifest = {}) {
    const folder = join(author, id.split(".").at(-1));
    run(author, join(bins, "create-hashieh-plugin"), [id, folder]);
    const file = join(folder, "affine-plugin.json");
    const own = JSON.parse(await readFile(file, "utf8"));
    const write = (changes) =>
      writeFile(file, JSON.stringify({ ...own, activation: ["onStartup"], contributes: {}, ...manifest, ...changes }));
    await write();
    await writeFile(join(folder, "renderer.ts"), renderer);
    return { folder, write };
  }
  const greeter = await plugin(
    provider,
    `import type { PluginContext } from "@hashieh-ext/api";
import type { Greeter } from "./exports";
export function activate(ctx: PluginContext): Greeter {
  let greeted = 0;
  const greet = (name: string) => {
    ctx.plugins.emit("greeted", { name, count: ++greeted });
    return ctx.plugin.version + " greets " + name;
  };
  ctx.plugins.provide({ greet: ([name]) => greet(String(name)) });
  return { greet };
}
`,
  );
  await writeFile(
    join(greeter.folder, "exports.d.ts"),
    "export type Greeter = { greet(name: string): string };\n",
  );
  tsc(greeter.folder);
  const releases = join(author, "releases");
  for (const version of ["1.0.0", "1.1.0", "2.0.0"]) {
    await greeter.write({ version });
    run(greeter.folder, join(bins, "hashieh-plugin"), ["pack"]);
    await mkdir(join(releases, version), { recursive: true });
    await copyFile(
      join(greeter.folder, "catalog", provider + ".zip"),
      join(releases, version, provider + ".zip"),
    );
  }
  await rm(greeter.folder, { recursive: true });
  const visitor = await plugin(
    consumer,
    `import type { PluginContext } from "@hashieh-ext/api";
import type { Greeter } from "./types/${provider}";
export function activate(ctx: PluginContext) {
  const id = "${provider}";
  const greeted: string[] = [];
  ctx.plugins.on(id, "greeted", (event) => greeted.push(JSON.stringify(event)));
  return {
    greeted,
    direct: () => ctx.plugins.exports<Greeter>(id).greet("a visitor"),
    called: () => ctx.plugins.invoke(id, "greet", ["a caller"]),
  };
}
`,
    { dependencies: { [provider]: "^1.0.0" } },
  );
  const first = join(releases, "1.0.0", provider + ".zip");
  run(visitor.folder, join(bins, "hashieh-plugin"), ["types", first]);
  tsc(visitor.folder);
  run(visitor.folder, join(bins, "hashieh-plugin"), ["doctor", "--with", first]);
  // One catalog of both, as a server offers them, for each provider.
  for (const version of ["1.0.0", "1.1.0", "2.0.0"]) {
    run(visitor.folder, join(bins, "hashieh-plugin"), [
      "catalog",
      ".",
      join(releases, version, provider + ".zip"),
      "--out",
      join(releases, version, "catalog"),
    ]);
  }
  await writeFile(
    join(visitor.folder, "together.test.mjs"),
    `import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, expectNoLeaks, releaseFromDirectory } from "@hashieh-ext/test-kit";

const read = (version, id) => releaseFromDirectory(${JSON.stringify(releases)} + "/" + version + "/catalog/" + id);
const provider = "${provider}";
const consumer = "${consumer}";
test("two independent packages work together, through updates and failures", async (t) => {
  const lab = await createWorkspace();
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await assert.rejects(editor.install(await read("1.0.0", consumer)), /greeter/);
  await editor.install([await read("1.0.0", consumer), await read("1.0.0", provider)]);
  const used = () => editor.plugin(consumer).exports;
  assert.equal(used().direct(), "1.0.0 greets a visitor");
  assert.equal(await used().called(), "1.0.0 greets a caller");
  assert.deepEqual(used().greeted.map(JSON.parse), [
    { name: "a visitor", count: 1 },
    { name: "a caller", count: 2 },
  ]);
  await editor.install(await read("1.1.0", provider));
  assert.equal(used().direct(), "1.1.0 greets a visitor");
  await editor.install(await read("2.0.0", provider)).catch(() => {});
  assert.notEqual(editor.plugin(consumer).status, "active");
  assert.match(editor.plugin(consumer).reason, /greeter.*2\\.0\\.0/);
  await editor.plugin(provider).rollback();
  assert.equal(used().direct(), "1.1.0 greets a visitor");
  await expectNoLeaks(editor.plugin(consumer), () => used().called());
  await editor.plugin(provider).disable();
  assert.equal(editor.plugin(consumer).status, "disabled");
  await editor.plugin(provider).enable();
  await editor.plugin(consumer).enable();
  assert.equal(used().direct(), "1.1.0 greets a visitor");
});
`,
  );
  process.stdout.write(
    run(visitor.folder, process.execPath, ["--test", "together.test.mjs"]),
  );
  console.log(
    JSON.stringify({
      packedPackages: [...tarballs.keys()],
      host,
      independentAuthor: true,
      independentProvider: true,
      types: true,
      pluginOnlyFixtureUpdates: true,
    }),
  );
} finally {
  await rm(root, { recursive: true, force: true });
}
