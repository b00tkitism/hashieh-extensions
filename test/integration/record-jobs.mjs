import assert from "node:assert/strict";
export async function testRecordJobs(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const seed = await page.evaluate(() => capabilityFixture.startJobChecks());
  if (seed.local) {
    assert.equal(seed.list, "unavailable");
    console.log("Durable schedules require a connected workspace");
    return;
  }
  assert.equal(typeof seed.list, "number");
  const labels = fa
    ? {
        schedule: "تأیید زمان‌بندی",
        pause: "توقف موقت زمان‌بندی",
        resume: "ادامهٔ زمان‌بندی",
        cancel: "لغو زمان‌بندی",
      }
    : {
        schedule: "Approve schedule",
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
  assert.equal(await change("pause"), "paused");
  await check("paused");
  assert.deepEqual(
    await page.evaluate(() => capabilityFixture.invalidJobControls()),
    ["stale", "not_found", "not_found"],
  );
  assert.equal(await change("resume"), "active");
  assert.equal(await change("cancel"), "cancelled");
  await check("cancelled");
  console.log(
    "Reviewed a time zone and two steps, declined, scheduled, paused, rejected stale controls, resumed and cancelled",
  );
}
