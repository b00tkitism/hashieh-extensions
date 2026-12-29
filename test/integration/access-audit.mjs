import assert from "node:assert/strict";

export async function testAccessAudit(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  assert(await page.evaluate(() => capabilityFixture.auditSupported()));
  const wait = { timeout: 30000 };
  const action = () => page.evaluate(() => capabilityFixture.exerciseAudit());
  const allowed = () =>
    page.evaluate(() => capabilityFixture.auditCalendarAllowed());
  const press = async (target, key = "Enter") => {
    await expect(target).toBeVisible(wait);
    await target.scrollIntoViewIfNeeded();
    if (mobile) await touch(target);
    else {
      await target.focus();
      await page.keyboard.press(key);
    }
  };
  const root = mobile
    ? page
        .getByRole("dialog")
        .filter({ has: page.locator("[data-settings-target]") })
    : page.getByTestId("setting-modal");
  const { id, outcomes } = await action();
  assert.deepEqual(outcomes, ["invalid", "missing_capability", "invalid"]);
  assert(await allowed());
  await page.evaluate(() =>
    capabilityFixture.openSettingsPage({ page: "extensions" }),
  );
  const row = root.locator("article[data-plugin=" + JSON.stringify(id) + "]");
  const grant = row.locator(
    '[data-permission="calendar.read"] input[role="switch"]',
  );
  try {
    const expand = row.locator(".ext-summary button[aria-expanded]");
    await expect(expand).toBeVisible(wait);
    if ((await expand.getAttribute("aria-expanded")) === "false")
      await press(expand);
    await press(grant, "Space");
    await expect.poll(allowed, wait).toBe(false);
    await press(grant, "Space");
    await expect.poll(allowed, wait).toBe(true);
    const audit = row.locator("[data-access-audit]");
    const summary = audit.locator("summary");
    await expect(summary).toHaveText(fa ? "سابقهٔ دسترسی" : "Access history");
    if ((await audit.getAttribute("open")) === null) await press(summary);
    const panel = audit.locator("[data-access-panel]");
    const ready = () =>
      expect(panel).toHaveAttribute("aria-busy", "false", wait);
    const notice = panel.getByRole("status");
    await ready();
    const filter = panel.locator("select");
    const items = panel.locator("[data-access-kind]");
    const match = (kind, status) =>
      panel
        .locator(
          '[data-access-kind="' +
            kind +
            '"][data-access-status="' +
            status +
            '"]',
        )
        .first();
    await expect(match("permission", "granted")).toContainText(
      "calendar.read",
      wait,
    );
    await expect(match("permission", "revoked")).toContainText(
      "calendar.read",
      wait,
    );
    await expect(match("workspace", "failed")).toBeVisible(wait);
    await expect(match("fetch", "refused")).toBeVisible(wait);
    await expect(match("external", "failed")).toContainText(
      "audit.example.test:8443",
      wait,
    );
    await expect(panel).not.toContainText(/private[- ]/);
    await filter.selectOption("network");
    await expect(match("external", "failed")).toContainText(
      fa ? "باز کردن پیوند خارجی" : "Open external link",
    );
    await expect(match("permission", "revoked")).toHaveCount(0);
    await filter.selectOption("actions");
    await expect(match("workspace", "failed")).toBeVisible();
    await expect(match("external", "failed")).toHaveCount(0);
    await filter.selectOption("grants");
    await expect(match("permission", "revoked")).toContainText("calendar.read");
    await filter.selectOption("all");
    const clear = panel.locator("[data-access-clear]");
    const confirm = panel.locator("[data-access-confirm]");
    await press(clear);
    await press(panel.locator("[data-access-cancel]"));
    await expect(confirm).toHaveCount(0);
    await expect(items.first()).toBeVisible();
    await press(clear);
    await action();
    await press(confirm);
    await expect(notice).toContainText(
      fa ? "سابقه تغییر کرده" : "History changed",
      wait,
    );
    await expect(items.first()).toBeVisible();
    await press(panel.locator("[data-access-refresh]"));
    await ready();
    await expect(notice).toHaveText("", wait);
    await press(clear);
    await press(confirm);
    await expect(items).toHaveCount(0, wait);
    await ready();
    await expect(clear).toBeDisabled(wait);
    await press(summary);
    await expect(panel).toHaveCount(0);
    await press(summary);
    await ready();
    await expect(items).toHaveCount(0, wait);
    await press(summary);
  } finally {
    if (!(await allowed()) && (await grant.count()))
      await press(grant, "Space");
    if (await root.count()) {
      if (mobile) await press(root.getByTestId("page-header-back"));
      else await page.keyboard.press("Escape");
      await expect(root).toHaveCount(0, wait);
    }
  }
}
