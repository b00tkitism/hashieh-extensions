import assert from "node:assert/strict";

export async function testIsolated(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const wait = { timeout: 20_000 };
  const initial = await page.evaluate(() => capabilityFixture.isolatedStatus());
  assert(initial.supported);
  assert(initial.registered, "Isolated fixture command missing at startup");
  assert.notEqual(initial.owner, initial.id);
  const start = (withArgument = false) =>
    page.evaluate(
      (args) => capabilityFixture.startIsolated(args),
      withArgument,
    );
  const result = () => page.evaluate(() => capabilityFixture.isolatedResult());
  const press = async (button) => {
    await expect(button).toBeVisible(wait);
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else await button.press("Enter");
  };
  const dialog = page.getByRole("alertdialog", {
    name: fa ? "فرمان ایزوله" : "Isolated command",
    exact: true,
  });
  const review = async () => {
    await start();
    try {
      await expect(dialog).toBeVisible(wait);
    } catch (error) {
      const current = await page.evaluate(() =>
        capabilityFixture.isolatedStatus(),
      );
      const status = await Promise.race([
        result(),
        page.waitForTimeout(100).then(() => "pending"),
      ]);
      const pending = await page.locator("dialog.ext-review[open]").count();
      const workerRequests = await page.evaluate(
        () =>
          performance
            .getEntriesByType("resource")
            .filter(({ name }) => name.includes("isolated-program")).length,
      );
      throw new Error(
        `Missing isolated review (registered=${current.registered}, supported=${current.supported}, earlier invalid argument rejected, status=${status}, reviews=${pending}, worker requests=${workerRequests})`,
        { cause: error },
      );
    }
    const fields = dialog.locator(".ext-decision dd");
    await expect(fields).toHaveCount(7);
    await expect(fields.nth(0)).toContainText(initial.id);
    await expect(fields.nth(1)).toContainText(initial.id + ".count");
    await expect(fields.nth(3)).toHaveText("counter");
    await expect(fields.nth(6)).toHaveText(/^sha256:[a-f0-9]{64}$/);
    const proposed = Number(await fields.nth(5).textContent());
    assert(Number.isSafeInteger(proposed) && proposed >= 1);
    await expect(fields.nth(2)).toHaveText(
      `Ready · ${initial.platform} · شمارش ${proposed}`,
    );
    await expect(fields.nth(4)).toHaveText(
      proposed === 1 ? "null" : String(proposed - 1),
    );
    return proposed;
  };
  const answer = async (accept) => {
    await press(
      accept
        ? dialog.getByRole("button", {
            name: fa ? "ذخیره در این دستگاه" : "Save on this device",
            exact: true,
          })
        : dialog.locator(".ext-footer .ext-button").first(),
    );
    await expect(dialog).toHaveCount(0, wait);
    assert.equal(await result(), "done");
  };
  await start(true);
  assert.equal(await result(), "invalid");
  const prior = await review();
  await answer(false);
  assert.equal(await review(), prior);
  await answer(true);
  assert.equal(await review(), prior + 1);
  await answer(false);
  const root = mobile
    ? page
        .getByRole("dialog")
        .filter({ has: page.locator("[data-settings-target]") })
    : page.getByTestId("setting-modal");
  assert.deepEqual(
    await page.evaluate(() =>
      capabilityFixture.openSettingsPage({ page: "extensions" }),
    ),
    { status: "opened" },
  );
  try {
    const row = root.locator(`article[data-plugin="${initial.id}"]`);
    await expect(row.locator("[data-isolated-execution]")).toContainText(
      fa ? "برنامهٔ محدود" : "restricted program",
      wait,
    );
  } finally {
    if (mobile) await press(root.getByTestId("page-header-back"));
    else await page.keyboard.press("Escape");
    await expect(root).toHaveCount(0, wait);
  }
}
