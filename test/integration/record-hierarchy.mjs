import assert from "node:assert/strict";

export async function testRecordHierarchy(page, _expect, mobile, fa) {
  const result = await page.evaluate(() =>
    capabilityFixture.exerciseHierarchy(),
  );
  const { root, first, second, firstVersion, secondVersion } = result;
  assert(result.enabled);
  assert.deepEqual(result.left, [first, root, 10, "outlineTree", firstVersion]);
  assert.deepEqual(result.right, [
    second,
    root,
    20,
    "outlineTree",
    secondVersion,
  ]);
  assert.deepEqual(result.direct, [first, root]);
  assert.deepEqual(result.cycle, {
    status: "invalid",
    issues: [{ field: "up", code: "cycle" }],
  });
  assert.deepEqual(result.invalid, result.cycle);
  assert.equal(result.stale, "stale");
  assert.equal(result.oldPage, "stale");
  assert.deepEqual(result.reordered, [second, first]);
  assert.deepEqual(result.moved, { label: "Second", up: root, rank: 5 });
  assert.deepEqual(result.parents, [second, root]);
  assert.equal(result.detached, "ok");
  assert.equal(result.final, 0);
  console.log(
    "record hierarchy",
    mobile ? "mobile" : "desktop",
    fa ? "fa" : "en",
  );
}
