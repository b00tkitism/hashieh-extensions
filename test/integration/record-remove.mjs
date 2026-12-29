import assert from "node:assert/strict";

export async function testRecordRemove(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const { id, asset } = await page.evaluate(() =>
    capabilityFixture.prepareRecordRemoval(),
  );
  const review = async (approve) => {
    await page.evaluate(() => capabilityFixture.startRecordRemoval());
    const dialog = page.getByRole("alertdialog", {
      name: fa ? "این رکورد حذف شود؟" : "Delete this record?",
      exact: true,
    });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    for (const text of ["sample", id, asset, "متن برای حذف"])
      await expect(dialog).toContainText(text);
    const target = approve
      ? dialog.getByRole("button", {
          name: fa ? "حذف رکورد" : "Delete record",
          exact: true,
        })
      : dialog.locator(".ext-close");
    await target.scrollIntoViewIfNeeded();
    if (mobile) await touch(target);
    else if (approve) await target.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0, { timeout: 15000 });
    return page.evaluate(() => capabilityFixture.finishRecordRemoval());
  };
  const state = () =>
    page.evaluate(() => capabilityFixture.removedRecordState());
  assert.equal(await review(false), "cancelled");
  assert.deepEqual(await state(), { row: "ok", file: "فایل" });
  assert.equal(await review(true), "removed");
  const after = await state();
  assert.equal(after.row, "not_found");
  assert.equal(after.reuse, "conflict");
  assert(
    ["not_found", "stale", "permission_denied"].includes(after.file),
    after.file,
  );
  console.log(
    "reviewed deletion, cancellation, attachment cleanup and reserved ID",
  );
}
