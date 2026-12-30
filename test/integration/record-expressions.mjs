import assert from "node:assert/strict";

export async function testRecordExpressions(page) {
  const cloud = await page.evaluate(() => capabilityFixture.workspace().kind === "cloud");
  const results = await page.evaluate(() => capabilityFixture.checkRecordExpressions());
  const samples = [["sensor", "coast", "ridge"], ["asset", "film", "print"]];
  assert.deepEqual(results, samples.map(([type, a, b]) => cloud ? {
    type, invalid: "invalid", total: 3, paths: [true, true], amounts: [0, 4, 9],
    grouped: [
      [[a, true, "2024-02-01"], [2, 2], 2, 4],
      [[b, false, "2024-03-01"], [1, 1], 1, 9],
    ],
    groups: 2, last: true, expired: "expired", changed: "stale", point: true,
    series: [[true, 1, 0], [true, 1, 5]],
  } : { type, invalid: "invalid", current: "unavailable", past: "unavailable" }));
  console.log("record expressions · two schemas", cloud ? "paths, groups and historical totals" : "local availability");
}
