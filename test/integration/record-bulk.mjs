import assert from "node:assert/strict";

export async function testRecordBulk(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const wait = { timeout: 20_000 };
  assert(await page.evaluate(() => capabilityFixture.recordBulkSupported()));
  const title = fa ? "بازبینی تغییرات رکوردها" : "Review record changes";
  const apply = fa ? "اعمال تغییرات" : "Apply changes";
  const restore = fa ? "بازیابی مقادیر قبلی" : "Restore previous values";
  const review = page.getByRole("alertdialog", { name: title, exact: true });
  const preview = () =>
    page.evaluate(() => capabilityFixture.previewRecordBulk());
  const statuses = (value) => value.items.map((item) => item.status);
  const decide = async (accept, plan, undo = false) => {
    await page.evaluate(
      (value) => capabilityFixture.startRecordBulk(value),
      undo,
    );
    await expect(review).toBeVisible(wait);
    await expect(review).toContainText("Before · پیش");
    await expect(review).toContainText("After · پس");
    await expect(review).toContainText(plan.items[0].id);
    await expect(review).not.toContainText(plan.items[2].id);
    await expect(review).not.toContainText("Omit from review");
    if (undo) await expect(review).not.toContainText(plan.items[1].id);
    else await expect(review).toContainText("Added · تازه");
    const button = accept
      ? review.getByRole("button", {
          name: undo ? restore : apply,
          exact: true,
        })
      : review.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(review).toHaveCount(0, wait);
    return page.evaluate(() => capabilityFixture.recordBulkResult());
  };
  try {
    const plan = await preview();
    assert.deepEqual(statuses(plan), ["ready", "ready", "invalid"]);
    assert.deepEqual(plan.items[2].issues, [
      { field: "color", code: "choice" },
    ]);
    assert.deepEqual(plan.progress.at(-1), {
      stage: "preview",
      completed: 3,
      total: 3,
    });
    const rejected = await decide(false, plan);
    assert.equal(rejected.status, "cancelled");
    assert.deepEqual(statuses(rejected), ["cancelled", "cancelled", "invalid"]);
    assert.equal(rejected.values.title, "Before · پیش");
    assert.equal(rejected.second, "not_found");
    assert.equal(rejected.undo, false);
    const again = await preview();
    assert.deepEqual(again.items, plan.items);
    const saved = await decide(true, again);
    assert.equal(saved.status, "partial");
    assert.deepEqual(statuses(saved), ["saved", "saved", "invalid"]);
    assert.equal(saved.values.title, "After · پس");
    assert.equal(saved.values.color, "blue");
    assert.equal(saved.values.amount, undefined);
    assert.equal(saved.second, "Added · تازه");
    assert.equal(saved.undo, true);
    assert.deepEqual(saved.progress.at(-1), {
      stage: "apply",
      completed: 2,
      total: 2,
    });
    const undone = await decide(true, again, true);
    assert.equal(undone.status, "finished");
    assert.deepEqual(statuses(undone), ["saved"]);
    assert.deepEqual(undone.values, rejected.values);
    assert.equal(undone.second, "Added · تازه");
    assert.equal(undone.undo, false);
    assert.deepEqual(undone.progress.at(-1), {
      stage: "undo",
      completed: 1,
      total: 1,
    });
  } finally {
    await page.evaluate(() => capabilityFixture.closeRecordBulk());
  }
}
