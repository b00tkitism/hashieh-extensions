import assert from "node:assert/strict";

export async function testRecordSync(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const engine = page.context().browser()?.browserType().name() ?? "native";
  const channel =
    "feed_" + engine + (mobile ? "_mobile" : "_desktop") + (fa ? "_fa" : "_en");
  const sample = await page.evaluate(
    (source) => capabilityFixture.beginRecordSync(source),
    channel,
  );
  if (sample.local) {
    assert.equal(sample.result, "unavailable");
    console.log("Server checkpoint refused on a local workspace");
    return;
  }
  const check = () => page.evaluate(() => capabilityFixture.checkRecordSync());
  const title = fa
    ? "بازبینی نشانگر همگام‌سازی"
    : "Review synchronization checkpoint";
  const confirm = fa ? "اعمال همه تغییرات" : "Apply all changes";
  const advance = async (accept) => {
    await page.evaluate(() => {
      window.syncRecordDone = false;
      window.syncRecordResult = capabilityFixture
        .advanceRecordSync()
        .catch((error) => ({ code: error.code ?? error.name }))
        .finally(() => {
          window.syncRecordDone = true;
        });
    });
    await page.waitForFunction(
      () =>
        window.syncRecordDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 35000 },
    );
    if (await page.evaluate(() => window.syncRecordDone))
      assert.fail(
        "Missing checkpoint review " +
          JSON.stringify(await page.evaluate(() => window.syncRecordResult)),
      );
    const dialog = page.getByRole("alertdialog", { name: title, exact: true });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    for (const text of [
      sample.type,
      sample.source,
      sample.externalId,
      sample.cursor,
      sample.id,
      "Checkpoint",
    ])
      await expect(dialog).toContainText(text);
    const button = accept
      ? dialog.getByRole("button", { name: confirm, exact: true })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0, { timeout: 20000 });
    return page.evaluate(() => window.syncRecordResult);
  };
  assert.equal(await advance(false), "cancelled");
  assert.deepEqual(await check(), { cancelled: true });
  assert.equal(await advance(true), "saved");
  assert.equal(
    await page.evaluate(() => capabilityFixture.advanceRecordSync()),
    "conflict",
  );
  assert.deepEqual(await check(), {
    saved: true,
    origin: true,
    operation: true,
    mapping: true,
    row: true,
  });
  console.log("Checkpoint consent, exact mapping, origin and retry conflict");
}
