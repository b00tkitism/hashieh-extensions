import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { createWorkspace } from "@affine-ext/test-kit";

const checkout = resolve(process.argv[2] ?? "../affine");

// The kit's own offline guards answer before the host asks for its session, so
// a plugin cannot see this. A checkout that forwards to the real one can.
async function observedCheckout(t) {
  const root = await mkdtemp(join(tmpdir(), "kit-session-"));
  t.after(() => rm(root, { recursive: true }));
  const directory = "packages/frontend/plugin-host/test";
  const real = (file) => JSON.stringify(pathToFileURL(resolve(checkout, directory, file)));
  await mkdir(join(root, directory), { recursive: true });
  await writeFile(join(root, "package.json"), '{"version":"0.27.5"}');
  await writeFile(
    join(root, directory, "catalog-fixture.mjs"),
    `export * from ${real("catalog-fixture.mjs")};`,
  );
  await writeFile(
    join(root, directory, "load-module.mjs"),
    `import { Y, loadModule as load } from ${real("load-module.mjs")};
    export { Y };
    export const seen = [];
    export const loadModule = (path, globals, ...rest) => {
      seen.push(globals);
      return load(path, globals, ...rest);
    };`,
  );
  const { seen } = await import(pathToFileURL(join(root, directory, "load-module.mjs")));
  return { root, session: () => seen.find((globals) => globals?.fetch).fetch("/api/auth/session") };
}

test("the session check of a running plugin fails offline, and a restart still answers it", async (t) => {
  const { root, session } = await observedCheckout(t);
  const lab = await createWorkspace({ checkout: root });
  t.after(() => lab.dispose());
  const editor = await lab.editor("Session");
  await editor.install({
    manifest: {
      id: "org.example.session",
      name: "Session",
      version: "1.0.0",
      sdkVersion: "1.0.0",
      tier: "stable",
      main: "dist/renderer.js",
      platforms: ["web"],
      capabilities: [],
    },
    create: () => ({ activate() {} }),
  });
  assert.equal((await session()).ok, true);
  editor.setOnline(false);
  await assert.rejects(session(), { message: "Session offline" });
  await editor.restart();
  await assert.rejects(session(), { message: "Session offline" });
  editor.setOnline(true);
  assert.equal((await session()).ok, true);
});
