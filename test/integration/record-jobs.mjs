import assert from "node:assert/strict";
export async function testRecordJobs(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const start = () => page.evaluate(() => capabilityFixture.startJobChecks());
  let seed = await start();
  const dates = await page.evaluate(() =>
    capabilityFixture.previewJobCalendar(),
  );
  if (seed.local) {
    assert.equal(seed.list, "unavailable");
    assert.equal(dates, "unavailable");
    console.log("Durable schedules require a connected workspace");
    return;
  }
  assert.equal(typeof seed.list, "number");
  assert.deepEqual(dates, [
    Date.parse("2024-01-31T12:15:00Z"),
    Date.parse("2024-02-29T12:15:00Z"),
  ]);
  const labels = fa
    ? {
        schedule: "تأیید زمان‌بندی",
        event: "تأیید زمان‌بندی",
        replay: "اجرای دوبارهٔ رویدادها",
        batch: "تأیید تغییرات در پس‌زمینه",
        pause: "توقف موقت زمان‌بندی",
        resume: "ادامهٔ زمان‌بندی",
        cancel: "لغو زمان‌بندی",
      }
    : {
        schedule: "Approve schedule",
        event: "Approve schedule",
        replay: "Replay events",
        batch: "Approve background changes",
        pause: "Pause schedule",
        resume: "Resume schedule",
        cancel: "Cancel schedule",
      };
  const title = fa ? "بررسی کار زمان‌بندی‌شده" : "Review scheduled work";
  const inspect = () => page.evaluate(() => capabilityFixture.inspectJob());
  const check = async (state) =>
    assert.deepEqual(await inspect(), { state, fresh: true, count: 0 });
  const change = async (action, accept = true) => {
    await page.evaluate((kind) => {
      window.jobDone = false;
      window.jobResult = capabilityFixture
        .changeJob(kind)
        .catch((error) => ({ code: error.code ?? error.name }))
        .finally(() => {
          window.jobDone = true;
        });
    }, action);
    await page.waitForFunction(
      () => window.jobDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 35000 },
    );
    if (await page.evaluate(() => window.jobDone))
      assert.fail(
        "Missing " +
          action +
          " review " +
          JSON.stringify(await page.evaluate(() => window.jobResult)),
      );
    const dialog = page.getByRole("alertdialog", { name: title, exact: true });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    await expect(dialog).toContainText(seed.id);
    if (action === "schedule" || action === "resume") {
      await expect(dialog).toContainText("Asia/Tehran");
      await expect(dialog).toContainText("زمان‌بندی");
    }
    if (action === "event" || action === "replay") {
      await expect(dialog).toContainText("amount");
      await expect(dialog).toContainText("مستثنی");
      await expect(dialog).toContainText("reviewed");
      if (action === "replay")
        await expect(dialog).toContainText(
          fa ? "همهٔ رویدادهای ذخیره‌شده" : "All retained events",
        );
    }
    if (action === "batch") {
      await expect(dialog).toContainText("گروه یک");
      await expect(dialog).toContainText("گروه دو");
      await expect(dialog).toContainText(
        fa ? "تعداد تغییرات در هر تراکنش" : "Changes per transaction",
      );
    }
    const button = accept
      ? dialog.getByRole("button", { name: labels[action], exact: true })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0, { timeout: 20000 });
    return page.evaluate(() => window.jobResult);
  };
  assert.equal(await change("schedule", false), "declined");
  assert.equal(await inspect(), "not_found");
  assert.equal(await change("schedule"), "active");
  await check("active");
  assert.deepEqual(await page.evaluate(() => capabilityFixture.inspectJobSummary()), {
    summary: { waiting: 0, running: 0, retrying: 0, failed: 0, oldestReadyMs: 0 },
    timed: true,
  });
  assert.equal(await change("pause"), "paused");
  await check("paused");
  assert.deepEqual(
    await page.evaluate(() => capabilityFixture.invalidJobControls()),
    ["stale", "not_found", "not_found"],
  );
  assert.equal(await change("resume"), "active");
  assert.equal(await change("cancel"), "cancelled");
  await check("cancelled");
  seed = await start();
  assert.equal(await change("event"), "active");
  assert.equal(await change("replay"), "active");
  assert.equal(await change("cancel"), "cancelled");
  await check("cancelled");
  seed = await start();
  assert.equal(await change("batch", false), "declined");
  assert.equal(await inspect(), "not_found");
  assert.equal(await change("batch"), "active");
  assert.equal(await change("cancel"), "cancelled");
  await check("cancelled");
  console.log(
    "Reviewed scheduled work, conditional events and resumable groups, including replay, cancellation and server calendar preview",
  );
}
