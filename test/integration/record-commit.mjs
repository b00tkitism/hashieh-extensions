import assert from "node:assert/strict";
export async function testRecordCommit(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const prepared = await page.evaluate(() => capabilityFixture.prepareAtomic());
  assert.match(prepared.key, /^[a-f0-9]{8}-[a-f0-9]{4}-7/);
  const cloud = await page.evaluate(
    () => capabilityFixture.workspace().kind === "cloud",
  );
  const start = () => page.evaluate(() => capabilityFixture.dispatchAtomic());
  const finish = () => page.evaluate(() => capabilityFixture.finishAtomic());
  const receipt = () => page.evaluate(() => capabilityFixture.atomicReceipt());
  if (!cloud) {
    await start();
    assert.equal(await finish(), "unavailable");
    return;
  }
  assert.equal(await receipt(), null);
  const decide = async (accept) => {
    await start();
    const modal = page.getByRole("alertdialog", {
      name: fa
        ? "همه تغییرات رکوردها با هم اعمال شوند؟"
        : "Apply all record changes together?",
      exact: true,
    });
    await expect(modal).toBeVisible({ timeout: 20000 });
    for (const text of [prepared.first, prepared.second, "همه با هم", "Second"])
      await expect(modal).toContainText(text);
    const button = accept
      ? modal.getByRole("button", {
          name: fa ? "اعمال همه تغییرات" : "Apply all changes",
          exact: true,
        })
      : modal.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else await button.press("Enter");
    await expect(modal).toHaveCount(0);
    return finish();
  };
  assert.equal(await decide(false), "cancelled");
  assert.equal(await receipt(), null);
  const created = await decide(true);
  assert.equal(created.status, "committed", JSON.stringify(created));
  assert.deepEqual(await receipt(), {
    saved: [prepared.first, prepared.second],
    operation: created.operationId,
    same: true,
    current: [true, true],
    altered: "conflict",
  });
  console.log("cross-type commit, approval, cancellation, retry and recovery");
}
