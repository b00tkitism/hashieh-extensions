import assert from "node:assert/strict";

/** An issued ticket in a signed-in disposable workspace. Open exclusively
 * through the native inbox and verify state again after closing the menu. */
export async function testNativeRecordNotice(
  page,
  expect,
  mobile,
  fa,
  touch = (element) => element.tap(),
  marker,
) {
  assert.ok(typeof marker === "string" && marker.length > 0);
  const timeout = 25000;
  const activate = (item) => (mobile ? touch(item) : item.click());
  const navigation = (visible) =>
    page.evaluate(
      (visible) => capabilityFixture.workbenchSidebar("navigation", visible),
      visible,
    );
  const initial =
    mobile ||
    (await page.evaluate(() => capabilityFixture.workbenchLayout())).navigation;
  const all = () =>
    page.evaluate(() => capabilityFixture.workbenchRoute({ kind: "all" }));
  const panel = page.getByTestId("record-notices");
  const trigger = page
    .locator('[data-testid="notification-button"]:visible')
    .first();
  const first = panel.getByTestId("record-notice").first();
  const open = first.getByTestId("record-notice-open");
  const detail = first.getByTestId("record-notice-detail");
  const mark = first.getByTestId("record-notice-mark");
  const closeMenu = async () => {
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden({ timeout });
  };
  try {
    if (mobile) {
      await all();
      const home = page.locator(
        '#app-tabs:visible [role="tab"][aria-label="home"]',
      );
      await expect(home).toBeVisible({ timeout });
      await touch(home);
    } else if (!initial) await navigation(true);
    await expect(trigger).toBeVisible({ timeout });
    await trigger.click({ trial: true, timeout });
    if (mobile) {
      const alert = page.getByTestId("record-notice-dismiss");
      // A detached button signals normal auto-expiry. Keep the actual
      // element while tapping so we cannot hit a later notification.
      const close = await alert
        .elementHandle({ timeout: 700 })
        .catch(() => null);
      if (close) {
        try {
          // Wait for the entering alert to be stable and receive pointer
          // events before sending a real viewport touch in the WebView.
          if (await close.isVisible()) {
            await close.click({ trial: true, timeout: 2000 });
            await touch(close);
          }
        } catch (error) {
          if (
            await close.evaluate(
              (element) =>
                element.isConnected &&
                element.closest("li")?.getAttribute("data-removed") !== "true",
            )
          )
            throw error;
        } finally {
          await close.dispose();
        }
        await expect(alert).toBeHidden({ timeout: 6500 });
      }
      await trigger.click({ trial: true, timeout });
    }
    await activate(trigger);
    await expect(panel).toBeVisible({ timeout });
    await expect(panel.getByRole("heading")).toContainText(
      fa ? "فعالیت رکوردها" : "Record activity",
    );
    await expect(open).toHaveAttribute("data-unread", "true", { timeout });
    await expect(mark).toContainText(
      fa ? "علامت‌گذاری به‌عنوان خوانده‌شده" : "Mark as read",
    );
    await expect(panel).not.toContainText(marker);
    await expect(detail).toHaveCount(0);
    if (mobile) await touch(open);
    else {
      await page.keyboard.press("ArrowDown");
      await expect(open).toBeFocused();
      await page.keyboard.press("Enter");
    }
    await expect(detail).toContainText(marker, { timeout });
    await expect(open).toHaveAttribute("aria-expanded", "true");
    if (mobile) await touch(open);
    else await page.keyboard.press("Space");
    await expect(detail).toHaveCount(0);
    if (mobile) await touch(mark);
    else {
      await page.keyboard.press("Tab");
      await expect(mark).toBeFocused();
      await page.keyboard.press("Enter");
    }
    await expect(open).toHaveAttribute("data-unread", "false", { timeout });
    await closeMenu();
    await activate(trigger);
    await expect(open).toHaveAttribute("data-unread", "false", { timeout });
    await expect(panel).not.toContainText(marker);
    await activate(mark);
    await expect(open).toHaveAttribute("data-unread", "true", { timeout });
    await closeMenu();
    console.log(
      "Native record inbox preview, authorized open and read state passed",
    );
  } finally {
    if (await panel.isVisible()) await page.keyboard.press("Escape");
    if (mobile) await all();
    else if (!initial) await navigation(false);
  }
}

// Optional stronger check for the signed-in, foreground client that owns
// the channel. Start observing before committing so short toasts are visible.
export async function makeDeliveryWithAlertCheck(
  page,
  expect,
  mobile,
  fa,
  marker,
  { enabled = false, simulated = false, foreground = true } = {},
) {
  const commit = () => page.evaluate(() => capabilityFixture.makeDelivery());
  if (!enabled) return commit();
  if (!foreground) {
    console.log(
      "Background alerts unavailable on this client, verifying inbox only",
    );
    return commit();
  }
  assert.ok(typeof marker === "string" && marker.length > 0);
  await page.bringToFront();
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            document.visibilityState === "visible" &&
            navigator.onLine !== false,
        ),
      { timeout: 15000 },
    )
    .toBe(true);
  const title = fa ? "فعالیت رکوردها" : "Record activity";
  const alert = page
    .locator("li[data-sonner-toast]")
    .filter({ hasText: title })
    .first();
  const observe = async () => {
    await expect(alert).toBeVisible({ timeout: 55000 });
    const text = await alert.innerText();
    assert.ok(text.includes(title));
    if (!mobile)
      assert.ok(text.includes(fa ? "یک رکورد تغییر کرد" : "A record changed"));
    assert.ok(
      !text.includes(marker),
      "Foreground alert included a private value",
    );
  };
  const [, result] = await Promise.all([observe(), commit()]);
  assert.equal(result, "ok");
  const channel = mobile ? "mobile" : "desktop";
  await expect
    .poll(
      async () => {
        const history = await page.evaluate(() =>
          capabilityFixture.deliveryReceipts("follow"),
        );
        return history.filter((row) => row.channel === channel);
      },
      { timeout: 25000, intervals: [300, 650, 1350] },
    )
    .toEqual([{ channel, state: "sent", attempts: 1 }]);
  console.log(
    mobile && simulated
      ? "Emulated mobile browser received one in-app alert. OS push was not exercised."
      : "Verified one generic foreground in-app alert and receipt on " +
          channel,
  );
  return result;
}
