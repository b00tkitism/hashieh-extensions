// A folder as an author has it after `npm install`, made without a registry:
// the packages of this repository and the test kit with the checkout's host.
import { execFileSync } from "node:child_process";
import { cp, mkdir, readdir, symlink } from "node:fs/promises";
import { basename, join, resolve } from "node:path";

export const sdk = resolve(import.meta.dirname, "../..");

export async function authorFolder(root, checkout) {
  const modules = join(root, "node_modules");
  await mkdir(join(modules, "@hashieh-ext"), { recursive: true });
  await mkdir(join(modules, ".bin"));
  for (const name of await readdir(join(sdk, "node_modules"))) {
    if (!name.startsWith(".") && !["@hashieh-ext", "happy-dom"].includes(name)) {
      await symlink(join(sdk, "node_modules", name), join(modules, name));
    }
  }
  for (const name of ["api", "internals"]) {
    await cp(join(sdk, "packages", name), join(modules, "@hashieh-ext", name), {
      recursive: true,
      filter: (path) => basename(path) !== "node_modules",
    });
  }
  // The SDK itself has no page for tests; the checkout does.
  await symlink(
    join(checkout, "node_modules/happy-dom"),
    join(modules, "happy-dom"),
  );
  const kit = join(modules, "@hashieh-ext/test-kit");
  await cp(join(sdk, "packages/test-kit"), kit, {
    recursive: true,
    filter: (path) => !path.endsWith("dist") && !path.endsWith("node_modules"),
  });
  execFileSync(
    process.execPath,
    [
      join(checkout, "tools/extensions/bundle-test-host.mjs"),
      join(kit, "dist"),
    ],
    { cwd: checkout, stdio: "pipe", timeout: 180_000 },
  );
}

/** Run one step for a plugin and show what it printed if it fails. */
export function run(cwd, ...args) {
  try {
    return execFileSync(process.execPath, args, {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
      timeout: 240_000,
      // A test runner of its own, also when this runs inside `node --test`.
      env: { ...process.env, NODE_TEST_CONTEXT: undefined },
    });
  } catch (error) {
    throw new Error(
      `${args.join(" ")} failed in ${cwd}\n${error.stdout}\n${error.stderr}`,
    );
  }
}

const cli = join(sdk, "packages/cli");

/** Everything that an author does with a plugin before publishing it. */
export function checkPlugin(dir) {
  run(dir, join(cli, "bin.mjs"), "doctor", ".", "--platform", "android");
  const tsc = join(sdk, "node_modules/typescript/bin/tsc");
  run(dir, tsc, "-p", "tsconfig.json");
  run(dir, tsc, "-p", "tsconfig.test.json");
  run(dir, join(cli, "bin.mjs"), "build");
  run(dir, "--test", "renderer.test.ts");
  run(dir, join(cli, "bin.mjs"), "catalog", ".", "--out", "release");
}
