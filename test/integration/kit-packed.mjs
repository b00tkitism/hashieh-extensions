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
      for (const path of ["index.mjs", "index.d.ts", "browser.mjs", "browser.d.ts", "runtime.mjs", "dist/host.cjs", "dist/platform.cjs", "dist/undo.cjs", "dist/host.json"]) {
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
            name === "cli" ? "create-affine-plugin" : "@affine-ext/" + name,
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
    "kit-device.mjs",
    "kit-workers.mjs",
    "kit-assistant.mjs",
    "kit-mount.mjs",
    "kit-undo.mjs",
  ];
  for (const name of checks) {
    await copyFile(join(sdk, "test/integration", name), join(author, name));
  }
  await writeFile(
    join(author, "types.ts"),
    `
import { createAI, createHTTP, createWorkspace, type TestTool, type TestReview } from '@affine-ext/test-kit';
import type { AIEditPlan, Json } from '@affine-ext/api';
export async function author(checkout: string, plan: AIEditPlan, input: Json) {
  const http = createHTTP();
  http.enqueue({ url: 'https://api.example.org/', method: 'GET', status: 429, headers: { 'retry-after': '1' }, body: { ok: false }, wait: Promise.resolve() });
  const workspace = await createWorkspace({ checkout, ai: createAI(), http });
  const editor = await workspace.editor('Author');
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
  const installed = join(author, "node_modules/@affine-ext/test-kit");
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
  // What create-affine-plugin makes passes its own tests, without a checkout.
  run(author, join(author, "node_modules/.bin/create-affine-plugin"), [
    "org.example.hello",
    "hello",
  ]);
  const scaffold = join(author, "hello");
  process.stdout.write(run(scaffold, "npm", ["test"]));
  for (const config of ["tsconfig.json", "tsconfig.test.json"]) {
    run(scaffold, process.execPath, [require.resolve("typescript/bin/tsc"), "-p", config]);
  }
  console.log(
    JSON.stringify({
      packedPackages: [...tarballs.keys()],
      host,
      independentAuthor: true,
      types: true,
      pluginOnlyFixtureUpdates: true,
    }),
  );
} finally {
  await rm(root, { recursive: true, force: true });
}
