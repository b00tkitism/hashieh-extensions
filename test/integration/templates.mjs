// Every template of create-hashieh-plugin, as a new author uses it: scaffold,
// doctor, typecheck, build, test, catalog, and load what the catalog holds.
//
//   node test/integration/templates.mjs ../affine [name...]
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { authorFolder, checkPlugin, run, sdk } from "./authoring.mjs";

const [checkout = "../affine", ...only] = process.argv.slice(2);
const root = await mkdtemp(join(tmpdir(), "affine-templates-"));
try {
  await authorFolder(root, resolve(checkout));
  const { createWorkspace, releaseFromDirectory } = await import(
    pathToFileURL(join(root, "node_modules/@hashieh-ext/test-kit/index.mjs"))
  );
  const names = await readdir(join(sdk, "packages/cli/templates"));
  for (const name of only.length ? only : names.sort()) {
    const id = `org.example.${name}`;
    const dir = join(root, name);
    run(
      root,
      join(sdk, "packages/cli/create.mjs"),
      id,
      dir,
      "--template",
      name,
    );
    checkPlugin(dir);
    const lab = await createWorkspace({ dom: true });
    try {
      const editor = await lab.editor("A");
      await editor.install(
        await releaseFromDirectory(join(dir, "release", id)),
      );
      assert.notEqual(editor.plugin(id).status, "failed", name);
    } finally {
      await lab.dispose();
    }
    console.log(`Template ${name}: scaffolded, checked, tested and loaded.`);
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
