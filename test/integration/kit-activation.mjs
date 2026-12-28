// What the guides say about starting without a connection: a first sync that
// runs beside activate leaves the plugin running, with no failed start.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHTTP, createWorkspace } from "@hashieh-ext/test-kit";

const checkout =
  process.argv[2] === "-" ? undefined : (process.argv[2] ?? "../affine");
const id = "org.example.sync";
const manifest = {
  id,
  name: "Sync",
  version: "1.0.0",
  sdkVersion: "1.0.0",
  tier: "stable",
  main: "dist/renderer.js",
  platforms: ["web"],
  activation: ["onStartup"],
  capabilities: ["net"],
  hosts: ["api.example.org"],
  contributes: { commands: [{ id: "sync.now", title: "Sync now" }] },
};

test("an offline first sync in the background is no failed start", async (t) => {
  const http = createHTTP();
  http.respond(/items$/, { status: 200, body: "[]" });
  const lab = await createWorkspace({
    http,
    dom: true,
    checkout,
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  const failed = [];
  await editor.install({
    manifest,
    create: () => ({
      activate(ctx) {
        const sync = () => ctx.net.fetch("https://api.example.org/items");
        ctx.commands.register("sync.now", sync);
        // Not awaited: the plugin is ready whether or not this succeeds.
        sync().catch((error) => failed.push(error.code));
      },
    }),
  });
  editor.setOnline(false);
  // As many starts without a connection as turn off a plugin that fails.
  for (let start = 0; start < 3; start++) await editor.restart();
  await editor.ui.waitFor(() => failed.includes("offline"));
  const plugin = editor.plugin(id);
  assert.equal(plugin.status, "active");
  assert.equal(plugin.reason, undefined);
  editor.setOnline(true);
  await editor.restart();
  assert.equal((await editor.runCommand("sync.now")).status, 200);
});
