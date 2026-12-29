import assert from "node:assert/strict";

/** Synthetic workspaces only. Touch one existing fixture and restore its rule. */
export async function testWorkspaceExtensionPolicy(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const wait = { timeout: 30000 };
  const id = "org.example.scoped-notes";
  const ws = await page.evaluate(() => capabilityFixture.workspace());
  const press = async (target) => {
    await expect(target).toBeVisible(wait);
    await expect(target).toBeEnabled(wait);
    await target.scrollIntoViewIfNeeded();
    if (mobile) await touch(target);
    else {
      await target.focus();
      await page.keyboard.press("Enter");
    }
  };
  const root = mobile
    ? page
        .getByRole("dialog")
        .filter({ has: page.locator("[data-settings-target]") })
    : page.getByTestId("setting-modal");
  const section = root.locator("[data-workspace-extensions]");
  const entry = root.locator(`[data-plugin="${id}"]`);
  const edit = section.locator("[data-edit-policy]");
  const add = section.locator("[data-add-rule]");
  const discard = section.locator("[data-discard-policy]");
  const proposed = section.locator("[data-review-policy]");
  const saved = section.locator('[data-policy-message="success"]');
  const current = section.locator("[data-policy-current]");
  const rules = section.locator("[data-rule]");
  const dialog = page.getByRole("alertdialog", {
    name: fa ? "سیاست افزونه‌های فضای کاری" : "Workspace extension policy",
  });
  const ready = () =>
    expect(section).toHaveAttribute("data-workspace-extensions", "ready", wait);
  const review = async (cancel) => {
    await press(proposed);
    await expect(dialog).toBeVisible(wait);
    await expect(dialog).toContainText(ws.id);
    await expect(dialog).toContainText(id);
    if (cancel) {
      if (mobile) await press(dialog.locator(".ext-close"));
      else await page.keyboard.press("Escape");
    } else {
      await press(
        dialog.getByRole("button", {
          name: fa ? "اعمال سیاست فضای کاری" : "Apply workspace policy",
          exact: true,
        }),
      );
      await expect(saved).toBeVisible(wait);
      await ready();
    }
    await expect(dialog).toHaveCount(0, wait);
  };
  const findFixture = async () => {
    await expect(discard).toBeVisible(wait);
    for (const row of await rules.all()) {
      if ((await row.locator("input").first().inputValue()) === id) return row;
    }
  };
  let restore = false;
  try {
    assert.deepEqual(
      await page.evaluate(() =>
        capabilityFixture.openSettingsPage({ page: "extensions" }),
      ),
      { status: "opened" },
    );
    await expect(entry).toBeVisible(wait);
    if (ws.kind !== "cloud") {
      await expect(section).toHaveCount(0);
      await expect(entry).toHaveAttribute("data-enabled", "true");
      return;
    }
    await ready();
    await press(section.locator("summary"));
    await expect(section).toContainText(ws.id);
    await press(edit);
    assert.equal(await findFixture(), undefined);
    assert.equal(
      await section.locator("[data-default-policy]").inputValue(),
      "allow",
    );
    await expect
      .poll(
        () =>
          page.evaluate(() => globalThis.scopedNotesFixture?.info().allowed),
        wait,
      )
      .toBe(true);
    const info = await page.evaluate(() => scopedNotesFixture.info());
    assert.equal(info.id, id);
    const before = await current.textContent();
    await press(add);
    const row = rules.last();
    const [identifier, version] = [
      row.locator("input").first(),
      row.locator("input").last(),
    ];
    await identifier.fill(id);
    await version.fill("*");
    await press(proposed);
    await expect(
      section.locator('[data-policy-message="invalid"]'),
    ).toBeVisible(wait);
    await expect(dialog).toHaveCount(0);
    await version.fill(info.version);
    await row.locator("select").selectOption("recommend");
    await review(true);
    assert.equal(await current.textContent(), before);
    await expect(entry.locator("[data-workspace-recommendation]")).toHaveCount(
      0,
    );
    restore = true;
    await review(false);
    await expect(current).toContainText(id, wait);
    await expect(entry.locator("[data-workspace-recommendation]")).toBeVisible(
      wait,
    );
    await expect(entry).toHaveAttribute("data-enabled", "true");
    await press(edit);
    const target = await findFixture();
    assert.ok(target);
    await target.locator("select").selectOption("restrict");
    await review(false);
    await expect(entry).toHaveAttribute("data-enabled", "false", wait);
    await expect(entry).toContainText(
      fa ? "محدود شده توسط فضای کاری شما" : "Restricted by your workspace",
      wait,
    );
    await expect
      .poll(() => page.evaluate(() => !globalThis.scopedNotesFixture), wait)
      .toBe(true);
    await press(edit);
    const blocked = await findFixture();
    assert.ok(blocked);
    await press(blocked.getByRole("button"));
    await review(false);
    await expect(current).toHaveText(before, wait);
    restore = false;
    await expect(entry).toHaveAttribute("data-installed", "true");
    await expect(entry).toHaveAttribute("data-enabled", "false");
  } finally {
    if (restore) {
      if (await dialog.isVisible()) await press(dialog.locator(".ext-close"));
      await ready();
      if (await discard.isVisible()) await press(discard);
      await press(edit);
      const item = await findFixture();
      if (item) {
        await press(item.getByRole("button"));
        await review(false);
      } else await press(discard);
    }
    if (await root.count()) {
      if (mobile) await press(root.getByTestId("page-header-back"));
      else await page.keyboard.press("Escape");
      await expect(root).toHaveCount(0, wait);
    }
  }
}
