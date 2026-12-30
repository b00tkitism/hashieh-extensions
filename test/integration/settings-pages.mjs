import assert from "node:assert/strict";

export async function testSettingsPages(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  const wait = { timeout: 18000 };
  const api = (fn) => page.evaluate(fn);
  assert(await api(() => capabilityFixture.settingsPagesSupported()));
  assert(await api(() => capabilityFixture.preferenceEdit()));
  const section = await page.evaluate(
    (fa) => capabilityFixture.mountSettingsPage(fa),
    fa,
  );
  const target = { page: "section", id: section.id };
  const open = (to) =>
    page.evaluate(
      (destination) =>
        capabilityFixture
          .openSettingsPage(destination)
          .catch((e) => ({ code: e.code ?? e.name, issue: e.message })),
      to,
    );
  const shown = { status: "opened" };
  const root = mobile
    ? page
        .getByRole("dialog")
        .filter({ has: page.locator("[data-settings-target]") })
    : page.getByTestId("setting-modal");
  const area = root.locator("[data-settings-section]");
  const close = async () => {
    if (mobile) {
      const back = root.getByTestId("page-header-back");
      await expect(back).toBeVisible(wait);
      await touch(back);
    } else await page.keyboard.press("Escape");
    await expect(root).toHaveCount(0, wait);
  };
  const read = () => api(() => capabilityFixture.settingsRead());
  const peer = (key, value) =>
    page.evaluate(
      ({ key, value }) => capabilityFixture.settingsPeer(key, value),
      { key, value },
    );
  const press = async (b) => {
    await b.scrollIntoViewIfNeeded();
    if (mobile) await touch(b);
    else await b.press("Enter");
  };
  try {
    await peer("hints", false);
    await peer("density", "standard");
    await peer("other", "before");
    assert.deepEqual(await open(target), shown);
    await expect(area).toHaveCount(1, wait);
    await expect(area).toContainText(section.title);
    await expect(area).toContainText(section.description);
    await expect(area).toContainText("Test consumer");
    await expect(area.locator("[data-setting]")).toHaveCount(2);
    await expect(area.locator('[data-setting="other"]')).toHaveCount(0);
    const hints = area.getByRole("checkbox", { name: "Show hints" });
    const spacing = area.getByRole("combobox", { name: "List spacing" });
    await expect(hints).toBeVisible();
    await expect(hints).not.toBeChecked();
    if (mobile) await touch(hints);
    else await hints.press("Space");
    await expect(hints).toBeChecked();
    await spacing.selectOption({ label: "compact" });
    assert.equal((await open({ page: "about" })).code, "busy");
    await expect(hints).toBeChecked();
    await peer("other", "peer");
    const save = area.locator('button[type="submit"]');
    await press(save);
    await expect.poll(read, wait).toEqual([true, "compact", "peer"]);
    // A concurrent edit of the same field preserves the draft and latest
    // value. Overwrite would lose information even when both choose standard.
    await spacing.selectOption({ label: "standard" });
    await peer("density", "standard");
    await press(save);
    await expect(spacing).toHaveAttribute("aria-invalid", "true", wait);
    await expect(area.getByRole("alert")).toBeVisible();
    assert.deepEqual(await read(), [true, "standard", "peer"]);
    await press(area.locator('button[type="button"]'));
    await expect(area.getByRole("alert")).toHaveCount(0);
    await close();
    if (mobile)
      assert.equal((await open({ page: "shortcuts" })).code, "unavailable");
    else {
      assert.deepEqual(await open({ page: "shortcuts" }), shown);
      await expect(root.getByTestId("keyboard-shortcuts-title")).toBeVisible(
        wait,
      );
      await close();
    }
    assert.deepEqual(await open({ page: "about" }), shown);
    await expect(
      mobile
        ? root.locator('[data-settings-target="about"]')
        : root.getByTestId("about-title"),
    ).toBeVisible(wait);
    await close();
    assert.deepEqual(await open({ page: "extensions" }), shown);
    await expect(root.locator(".ext-settings").first()).toBeVisible(wait);
    await close();
    assert.deepEqual(await open({ page: "appearance" }), shown);
    if (mobile) {
      await expect(
        root.locator('[data-settings-target="appearance"]'),
      ).toBeVisible(wait);
      await close();
      assert.deepEqual(await open(target), shown);
    } else {
      const row = root.getByTestId(
        "plugin-section-org.example.capability-consumer-reading",
      );
      await expect(row).toBeVisible(wait);
      await row.click();
    }
    await expect(hints).toBeChecked(wait);
    await api(() => capabilityFixture.unmountSettingsPage());
    await expect(area).toHaveCount(0, wait);
    await close();
    assert.equal((await open(target)).code, "unavailable");
    await expect(root).toHaveCount(0);
    console.log("Verified native settings, guarded edits and removed section");
  } finally {
    await api(() => capabilityFixture.unmountSettingsPage());
  }
}
