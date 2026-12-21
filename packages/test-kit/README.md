# @affine-ext/test-kit

Use the kit in Node 22.24+ tests with a trusted BetterAFFiNE V12 checkout and its installed dependencies. Keep it in `devDependencies`. Its package export is Node-only. The checkout supplies the actual extension host, catalog reader, revision checks, plugin context, document methods and Yjs instance.

```js
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace } from "@affine-ext/test-kit";

test("offline changes arrive after reconnect", async (t) => {
  const lab = await createWorkspace({
    checkout: "../affine",
    paragraphs: { first: "Draft" },
  });
  t.after(() => lab.dispose());
  const a = await lab.editor("A");
  const b = await lab.editor("B");
  const release = {
    manifest: {
      id: "org.example.notes",
      version: "1.0.0",
      apiVersion: "^1.5.0",
      name: "Notes",
      main: "dist/renderer.js",
      tier: "stable",
      platforms: ["web"],
      capabilities: ["workspace.write"],
    },
    create: () => ({}),
  };
  await Promise.all([a.install(release), b.install(release)]);
  a.setOnline(false);
  a.doc.transact(() => a.doc.setText("first", "Review"));
  await lab.sync();
  assert.equal(b.doc.block("first").text, "Draft");
  a.setOnline(true);
  await lab.sync();
  assert.equal(b.doc.block("first").text, "Review");
});
```

`install` represents explicit approval. Supply `create()` to return a fresh plugin instance on every load. The fixture server uses unique renderer bytes per install. The host checks those bytes, then the kit calls the matching factory instead of executing a downloaded module. `install(release, { corrupt: true })` exercises integrity rejection. The fixture withdraws rejected downloads. After an approved release fails activation, call `rollback()` to explicitly restore the previous cached revision. `restart()` retains the profile, document and approvals. Reacquire `editor.doc`, `editor.context` and `editor.exports` after any revision change or restart.

Each editor models one plugin and one document with a separate in-memory IndexedDB and localStorage. `setWritable(false)` revokes writes. `setOnline(false)` disconnects awareness, the catalog and sync. `sync()` exchanges Yjs deltas and releases the current barriers of online editors. A later write during an outstanding barrier may require another `sync()`. Dispose editors and the workspace at test teardown.

The fixture uses a minimal paragraph and custom block store. It simulates awareness and transport. Use browser tests for actual rendering, browser storage quotas, Edgeless, module loading and synchronization with a server.
