import assert from "node:assert/strict";

export async function testAIControls(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const wait = { timeout: 20000 };
  const read = () => page.evaluate(() => capabilityFixture.readAIControls());
  const press = async (button) => {
    await expect(button).toBeVisible(wait);
    await expect(button).toBeEnabled(wait);
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else await button.press("Enter");
  };
  assert(await page.evaluate(() => capabilityFixture.aiControlsSupported()));
  const initial = await read();
  assert.deepEqual(initial.fields, [
    "approvedModels",
    "dailyLimit",
    "requestsToday",
    "resetsAt",
    "usage",
  ]);
  assert.equal(initial.resetsAt % 86_400_000, 0);
  assert(initial.usage.every((item) => item.extensionId === initial.id));
  const reviewLabel = fa ? "بازبینی کنش" : "Review action";
  const review = page.getByRole("dialog", { name: reviewLabel, exact: true });
  await page.evaluate(() => capabilityFixture.startAIControlReview());
  await expect(review).toBeVisible(wait);
  await expect(review.locator(".ext-ai-owner")).toContainText("Test consumer");
  await expect(review).toContainText("Example text stays out of history");
  await press(review.locator(".ext-footer .ext-button").first());
  await expect(review).toHaveCount(0, wait);
  assert.equal(
    await page.evaluate(() => capabilityFixture.aiControlReviewResult()),
    "rejected",
  );
  assert.deepEqual((await read()).usage, initial.usage);
  const root = mobile
    ? page
        .getByRole("dialog")
        .filter({ has: page.locator("[data-settings-target]") })
    : page.getByTestId("setting-modal");
  const row = root.locator(`article[data-plugin="${initial.id}"]`);
  const panel = row.locator("[data-ai-controls]");
  const field = panel.getByRole("spinbutton");
  const save = panel.locator("[data-ai-controls-save]");
  const open = async () => {
    assert.deepEqual(
      await page.evaluate(() =>
        capabilityFixture.openSettingsPage({ page: "extensions" }),
      ),
      { status: "opened" },
    );
    const expand = row.locator(".ext-summary button[aria-expanded]");
    await expect(expand).toBeVisible(wait);
    if ((await expand.getAttribute("aria-expanded")) === "false")
      await press(expand);
    const title = panel.locator("summary");
    await expect(title).toContainText(
      fa ? "تنظیمات و سابقهٔ هوش مصنوعی" : "AI controls and history",
    );
    if ((await panel.getAttribute("open")) === null) await press(title);
    await expect(field).toBeVisible(wait);
  };
  const close = async () => {
    if (mobile) await press(root.getByTestId("page-header-back"));
    else await page.keyboard.press("Escape");
    await expect(root).toHaveCount(0, wait);
  };
  const update = async (limit) => {
    await field.fill(String(limit));
    await field.blur();
    await press(save);
    await expect.poll(async () => (await read()).dailyLimit, wait).toBe(limit);
  };
  await open();
  try {
    await expect(field).toHaveValue(String(initial.dailyLimit));
    const history = panel.locator("[data-ai-controls-history]");
    await expect(history).toContainText(reviewLabel);
    await expect(history).toContainText(
      fa ? "کاری انجام نشد." : "Nothing was done.",
    );
    await expect(history).not.toContainText(
      "Example text stays out of history",
    );
    await expect(history).not.toContainText("Inspect synthetic activity");
    await field.fill("10001");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(save).toBeDisabled();
    const next = initial.dailyLimit === 0 ? 1 : 0;
    await field.fill(String(next));
    await expect(save).toBeEnabled(wait);
    await save.evaluate((button) => button.click());
    assert.equal((await read()).dailyLimit, initial.dailyLimit);
    await update(next);
    await close();
    await open();
    await expect(field).toHaveValue(String(next));
  } finally {
    if (!(await root.isVisible())) await open();
    if ((await read()).dailyLimit !== initial.dailyLimit)
      await update(initial.dailyLimit);
    await close();
  }
  const final = await read();
  assert.equal(final.dailyLimit, initial.dailyLimit);
  assert.deepEqual(final.approvedModels, initial.approvedModels);
  assert.deepEqual(final.usage, initial.usage);
}
