import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "esbuild";

const { outputFiles } = await build({
  entryPoints: ["addons/excalidraw/status.ts"],
  format: "esm",
  bundle: true,
  write: false,
});
const { deliveryStatus } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].contents).toString("base64")
);
const state = (changes) => ({
  status: "idle",
  pending: 0,
  savedLocally: 0,
  completed: 0,
  lastLocalMs: null,
  lastBatchMs: null,
  error: null,
  ...changes,
});

test("ordinary offline sync shows that the board is retrying", () => {
  const offline = state({
    status: "offline",
    pending: 2,
    savedLocally: 2,
    error: new Error("Network down"),
  });
  assert.deepEqual(deliveryStatus(offline), {
    label: " · Sync retrying",
    detail: " Network down",
  });
});

test("a refused change says where the drawing still is and what to do", () => {
  const denied = state({
    status: "failed",
    pending: 1,
    savedLocally: 3,
    completed: 2,
    error: new Error("No permission"),
  });
  assert.equal(deliveryStatus(denied).label, " · Only on this device");
  assert.match(deliveryStatus(denied).detail, /No permission.*Export/);
  const full = { ...denied, savedLocally: 2 };
  assert.equal(deliveryStatus(full).label, " · Not saved on this device");
});

test("a healthy board reports only the time of its last sync", () => {
  assert.equal(deliveryStatus(state({ status: "saving", pending: 1 })), null);
  assert.equal(deliveryStatus(state({ status: "syncing", pending: 1 })), null);
  assert.deepEqual(deliveryStatus(state()), { label: "", detail: "" });
  assert.equal(
    deliveryStatus(state({ lastBatchMs: 41.6 })).detail,
    " Last document sync: 42 ms.",
  );
});
