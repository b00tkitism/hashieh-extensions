import assert from "node:assert/strict";
import {
  makeDeliveryWithAlertCheck,
  testNativeRecordNotice,
} from "./record-notices.mjs";

export async function testRecordDelivery(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const seed = await page.evaluate(() =>
    capabilityFixture.startDeliveryTests(),
  );
  const device = await page.evaluate(() =>
    capabilityFixture.probeBackgroundAlerts(),
  );
  assert.equal(device.enabled, false);
  assert.ok(["disabled", "unavailable"].includes(device.transport));
  if (!device.supported) assert.equal(device.permission, "unsupported");
  if (seed.local) {
    assert.equal(seed.result, "unavailable");
    console.log("Server-managed deliveries require a connected workspace");
    return;
  }
  const title = fa ? "بررسی ارسال تغییرات رکورد" : "Review record delivery";
  const label = fa
    ? {
        follow: "ذخیرهٔ اشتراک",
        send: "تأیید ارسال",
        mute: "بی‌صدا کردن ارسال",
        remove: "توقف ارسال",
      }
    : {
        follow: "Save subscription",
        send: "Approve delivery",
        mute: "Mute delivery",
        remove: "Stop delivery",
      };
  const review = async (kind, action, accept = true) => {
    await page.evaluate(
      ([kind, action]) => {
        window.deliveryDone = false;
        window.deliveryResult = capabilityFixture
          .reviewDelivery(kind, action)
          .catch((error) => ({ code: error.code ?? error.name }))
          .finally(() => {
            window.deliveryDone = true;
          });
      },
      [kind, action],
    );
    await page.waitForFunction(
      () =>
        window.deliveryDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 35000 },
    );
    if (await page.evaluate(() => window.deliveryDone))
      assert.fail(
        "Missing " +
          kind +
          " " +
          action +
          " review " +
          JSON.stringify(await page.evaluate(() => window.deliveryResult)),
      );
    const dialog = page.getByRole("alertdialog", { name: title, exact: true });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    await expect(dialog).toContainText(
      kind === "follow" ? seed.record : seed.connection,
    );
    if (action === "save" && kind === "send") {
      await expect(dialog).toContainText("https://records.qa.invalid");
      await expect(dialog).toContainText("Fixture reader");
      await expect(dialog).toContainText("amount");
    }
    if (action === "save" && kind === "follow") {
      await expect(dialog).toContainText(fa ? "صندوق ورودی" : "Inbox");
      await expect(dialog).toContainText(
        fa
          ? "اگر یکی از شرط‌ها برقرار بود به من اطلاع بده"
          : "Notify me if any condition matches",
      );
      await expect(dialog).toContainText("owners");
      await expect(dialog).toContainText("code");
    }
    const button = accept
      ? dialog.getByRole("button", {
          name: label[action === "save" ? kind : action],
          exact: true,
        })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0, { timeout: 20000 });
    return page.evaluate(() => window.deliveryResult);
  };
  assert.equal(await review("send", "save", false), "cancelled");
  assert.equal(await review("send", "save"), "active");
  assert.equal(await review("send", "remove"), "removed");
  assert.equal(await review("follow", "save", false), "cancelled");
  assert.equal(await review("follow", "save"), "active");
  const receipts = (kind) =>
    page.evaluate((group) => capabilityFixture.deliveryReceipts(group), kind);
  assert.deepEqual(await receipts("follow"), []);
  assert.equal(
    await makeDeliveryWithAlertCheck(page, expect, mobile, fa, seed.marker, {
      enabled: process.argv.includes("--record-alerts"),
      simulated: mobile && !process.argv.includes("--android"),
    }),
    "ok",
  );
  await expect
    .poll(
      async () =>
        (await receipts("follow")).filter((row) => row.channel === "inbox"),
      { timeout: 55000, intervals: [300, 650, 1350] },
    )
    .toEqual([{ channel: "inbox", state: "sent", attempts: 1 }]);
  await testNativeRecordNotice(page, expect, mobile, fa, touch, seed.marker);
  assert.equal(await review("follow", "mute"), "muted");
  assert.deepEqual(await receipts("follow"), []);
  assert.equal(await review("follow", "remove"), "removed");
  console.log(
    "Reviewed a delivery, revoked it, followed one record and checked inbox, mute and removal",
  );
}
