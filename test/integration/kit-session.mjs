import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { createWorkspace } from "@hashieh-ext/test-kit";

const checkout = resolve(process.argv[2] ?? "../affine");

// The kit's own offline guards answer before the host asks for its session, so
// a plugin cannot see this. A checkout whose host script tells of its globals
// can.
async function observedCheckout(t) {
  const root = await mkdtemp(join(tmpdir(), "kit-session-"));
  t.after(() => rm(root, { recursive: true }));
  const bundler = "tools/extensions/bundle-test-host.mjs";
  await mkdir(join(root, "tools/extensions"), { recursive: true });
  await writeFile(
    join(root, bundler),
    `import { bundleTestHost as build } from ${JSON.stringify(pathToFileURL(resolve(checkout, bundler)))};
    export async function bundleTestHost() {
      const built = await build(${JSON.stringify(checkout)});
      const observe = "globalThis.__kitSession.push({ fetch });";
      built.scripts["host.cjs"] = Buffer.concat([Buffer.from(observe), built.scripts["host.cjs"]]);
      return built;
    }`,
  );
  const seen = (globalThis.__kitSession = []);
  t.after(() => delete globalThis.__kitSession);
  return { root, session: () => seen[0].fetch("/api/auth/session") };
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
