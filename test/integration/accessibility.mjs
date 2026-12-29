import assert from "node:assert/strict";

export async function testAccessibility(
  page,
  expect,
  mobile,
  fa,
  touch = (node) => node.tap(),
) {
  assert(await page.evaluate(() => capabilityFixture.accessibilitySupported()));
  // A signed-in workspace can still be changing the active account and
  // startup route. Both intentionally cancel outstanding announcements.
  if (
    await page.evaluate(() => capabilityFixture.workspace().kind === "cloud")
  ) {
    await expect
      .poll(() => page.evaluate(() => capabilityFixture.containsNotes([])), {
        timeout: 30000,
      })
      .toBe(true);
    await page.evaluate(() =>
      capabilityFixture.workbenchRoute({ kind: "all" }),
    );
    const all = mobile
      ? page
          .locator("header [data-active]")
          .filter({ hasText: /^docs$/i })
          .first()
      : page.getByTestId("workspace-docs-button").first();
    await expect(all).toHaveAttribute("data-active", "true", {
      timeout: 20000,
    });
  }
  const title = fa ? "دسترسی‌پذیری" : "Accessibility";
  const dialog = page.getByRole("dialog", { name: title, exact: true });
  const toolbar = dialog.getByRole("toolbar", {
    name: fa ? "ابزارها" : "Tools",
  });
  const button = (name) => toolbar.getByRole("button", { name, exact: true });
  const record = button(fa ? "ثبت" : "Mark");
  const back = button(fa ? "بازگشت" : "Return");
  const retry = button(fa ? "دوباره" : "Retry");
  const state = () =>
    page.evaluate(() => capabilityFixture.accessibilityState());
  const live = (role) =>
    dialog.locator('.affine-ext-toasts [role="' + role + '"]');
  const media = () =>
    page.evaluate(() => {
      const matches = (query) => matchMedia(query).matches;
      return {
        contrast: matches("(prefers-contrast: more)")
          ? "more"
          : matches("(prefers-contrast: less)")
            ? "less"
            : matches("(prefers-contrast: custom)")
              ? "custom"
              : "default",
        forcedColors: matches("(forced-colors: active)"),
        reducedTransparency: matches("(prefers-reduced-transparency: reduce)"),
        reducedMotion: matches("(prefers-reduced-motion: reduce)"),
      };
    });
  const original = await media();
  try {
    await page.evaluate((fa) => capabilityFixture.openAccessibility(fa), fa);
    await expect(toolbar).toBeVisible({ timeout: 15000 });
    await expect(toolbar).toHaveAttribute("aria-orientation", "horizontal");
    await expect(toolbar).toHaveAttribute("dir", fa ? "rtl" : "ltr");
    await expect(toolbar.locator("button[tabindex='0']")).toHaveCount(1);
    await expect(button(fa ? "خالی" : "Empty")).toBeDisabled();
    await record.press("Enter");
    assert.equal((await state()).mark, "accepted");
    await expect(live("status")).toContainText(
      fa ? " · موقعیت ثبت شد" : " · Position marked",
    );
    await expect(live("status")).toHaveAttribute("aria-live", "polite");
    await page.keyboard.press(fa ? "ArrowLeft" : "ArrowRight");
    await expect(back).toBeFocused();
    await page.keyboard.press("Space");
    await expect.poll(async () => (await state()).restored).toBe(true);
    await expect(record).toBeFocused();
    await page.keyboard.press("End");
    await expect(retry).toBeFocused();
    await page.keyboard.press("Home");
    await expect(record).toBeFocused();
    if (mobile) await touch(retry);
    else await retry.click();
    await expect.poll(async () => (await state()).presses).toBe(1);
    await expect(live("alert")).toHaveAttribute("aria-live", "assertive");
    await expect(live("alert")).toContainText(
      fa ? " · دوباره امتحان کنید" : " · Try again",
    );
    assert.deepEqual((await state()).preferences, original);
    await page.emulateMedia({
      reducedMotion: original.reducedMotion ? "no-preference" : "reduce",
      contrast: original.contrast === "more" ? "no-preference" : "more",
      forcedColors: original.forcedColors ? "none" : "active",
    });
    const updated = await media();
    assert.notEqual(updated.reducedMotion, original.reducedMotion);
    await expect.poll(async () => (await state()).preferences).toEqual(updated);
    assert.ok((await state()).updates > 0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    const count = (await state()).updates;
    await page.emulateMedia({
      reducedMotion: null,
      contrast: null,
      forcedColors: null,
    });
    await expect.poll(media).toEqual(original);
    assert.equal((await state()).updates, count);
  } finally {
    await page.evaluate(() => capabilityFixture.closeAccessibility());
    await page.emulateMedia({
      reducedMotion: null,
      contrast: null,
      forcedColors: null,
    });
  }
}
