import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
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
  for (const name of ["api", "test-kit"]) {
    const [packed] = JSON.parse(
      run(join(sdk, "packages", name), "npm", ["pack", "--json", "--pack-destination", packages]),
    );
    if (name === "test-kit") {
      for (const path of ["index.mjs", "index.d.ts", "ai.mjs", "tools.mjs"]) {
        assert(packed.files.some((file) => file.path === path));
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
      dependencies: Object.fromEntries(
        [...tarballs].map(([name, path]) => ["@affine-ext/" + name, "file:" + path]),
      ),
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
  await copyFile(join(sdk, "test/integration/kit-tools.mjs"), join(author, "check.mjs"));
  await writeFile(
    join(author, "types.ts"),
    `
import { createAI, createWorkspace, type TestTool, type TestReview } from '@affine-ext/test-kit';
import type { AIEditPlan, Json } from '@affine-ext/api';
export async function author(checkout: string, plan: AIEditPlan, input: Json) {
  const workspace = await createWorkspace({ checkout, ai: createAI() });
  const editor = await workspace.editor('Author');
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
  process.stdout.write(run(author, process.execPath, [join(author, "check.mjs"), checkout]));
  console.log(
    JSON.stringify({
      packedPackages: [...tarballs.keys()],
      independentAuthor: true,
      types: true,
      pluginOnlyFixtureUpdates: true,
    }),
  );
} finally {
  await rm(root, { recursive: true, force: true });
}
