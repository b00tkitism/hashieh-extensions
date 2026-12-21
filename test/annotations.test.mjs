import assert from "node:assert/strict";
import { test } from "node:test";
import * as Y from "yjs";
import { highlights, saveHighlight } from "../plugins/annotations/marks.ts";

const original = {
  id: "anchor",
  note: "Before",
  x: 0,
  y: 0,
  width: 0.3,
  height: 0.1,
};
const handle = (doc) => ({
  transact: (fn) => doc.transact(fn),
  ext: () => ({ entries: () => ({ "page:4": [original] }) }),
  records: (id) => {
    const records = doc.getMap(`ext:ir.abnoos.annotations:${id}`);
    return {
      set: (k, v) => records.set(k, v),
      entries: () => records.toJSON(),
    };
  },
});

test("offline PDF highlights converge; competing notes and deletions require explicit resolution", () => {
  const peers = [new Y.Doc(), new Y.Doc(), new Y.Doc()];
  for (const [i, doc] of peers.entries()) {
    const h = handle(doc);
    const before = highlights(h, "pdf", 4)[0];
    saveHighlight(h, "pdf", 4, { ...original, id: `other-${i}` });
    saveHighlight(
      h,
      "pdf",
      4,
      i === 2 ? null : { ...original, note: `version-${i}` },
      before,
    );
  }
  const updates = peers.map((doc) => Y.encodeStateAsUpdate(doc));
  for (const order of [updates, updates.toReversed()]) {
    const merged = new Y.Doc();
    for (const update of order) {
      Y.applyUpdate(merged, update);
    }
    const h = handle(merged);
    const marks = highlights(h, "pdf");
    assert.equal(marks.length, 4);
    const conflict = marks.find(({ mark }) => mark.id === original.id);
    assert.deepEqual(
      conflict.versions.map((v) => v?.note ?? "deleted").sort(),
      ["deleted", "version-0", "version-1"],
    );
    assert.equal(highlights(h, "pdf", 0).length, 0);
    saveHighlight(
      h,
      "pdf",
      4,
      { ...original, note: "Combined\nnotes", color: "Blue" },
      conflict,
    );
    assert.match(saveHighlight(h, "pdf", 4, null, conflict), /changed/);
    const resolved = highlights(h, "pdf").find(
      ({ mark }) => mark.id === original.id,
    );
    assert.equal(resolved.versions.length, 1);
    assert.equal(resolved.mark.note, "Combined\nnotes");
    assert.equal(resolved.mark.color, "Blue");
    saveHighlight(h, "pdf", 4, null, resolved);
    assert.equal(highlights(h, "pdf").length, 3);
  }
});
