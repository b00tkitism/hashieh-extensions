import assert from "node:assert/strict";

export async function testDatabaseActions(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  assert(
    await page.evaluate(() => capabilityFixture.databaseActionsSupported()),
  );
  const cloud = await page.evaluate(
    () => capabilityFixture.workspace().kind === "cloud",
  );
  const ready = (ids) =>
    expect
      .poll(
        () => page.evaluate((ids) => capabilityFixture.containsNotes(ids), ids),
        { timeout: 30000 },
      )
      .toBe(true);
  if (cloud) await ready([]);
  const at = await page.evaluate(() => capabilityFixture.newActionDatabase());
  const { workspaceId, docId, blockId, viewId, rowId } = at;
  if (cloud) await ready([docId]);
  await page.evaluate((id) => capabilityFixture.goToNote(id), docId);
  const database = page
    .locator('editor-host [data-block-id="' + blockId + '"]')
    .first();
  const checkbox = database.locator(".affine-database-checkbox").first();
  await expect(checkbox).toBeVisible({ timeout: 24000 });
  const readOnly =
    mobile &&
    (await database
      .locator("affine-database-title textarea")
      .first()
      .isDisabled());
  const trigger = database
    .locator(
      'button.data-view-more-actions[data-action-row="' +
        rowId +
        '"][data-action-column="انجام"]',
    )
    .first();
  const item = (name) =>
    page
      .locator("affine-menu-button,mobile-menu-button")
      .filter({ hasText: name })
      .first();
  const row = item("Inspect row"),
    cell = item("Inspect cell"),
    finish = item("Finish item");
  const stop = () =>
    page.evaluate(() => capabilityFixture.stopDatabaseActions());
  const received = () =>
    page.evaluate(() => capabilityFixture.selectedDatabaseTargets());
  const address = {
    workspaceId,
    docId,
    blockId,
    viewId,
    rowId,
    selectedRowIds: [rowId],
    writable: !readOnly,
  };
  const choose = async (locator) => {
    await locator.scrollIntoViewIfNeeded();
    if (mobile) await touch(locator);
    else await locator.click();
  };
  const expected = [];
  const selected = async (result) => {
    expected.push(result);
    await expect.poll(received, { timeout: 16000 }).toEqual(expected);
  };
  const open = async () => {
    if (mobile) {
      await expect(trigger).toHaveAttribute(
        "aria-label",
        fa ? "عملیات بیشتر برای ردیف و سلول" : "More row and cell actions",
      );
      await choose(trigger);
    } else await checkbox.click({ button: "right" });
    await expect(row).toBeVisible();
    await expect(row).toContainText(fa ? "عملیات ردیف" : "Row actions");
    await expect(cell).toContainText(fa ? "عملیات سلول" : "Cell actions");
    if (readOnly) await expect(finish).toHaveCount(0);
    else await expect(finish).toBeVisible();
  };
  await page.evaluate((at) => capabilityFixture.showDatabaseActions(at), at);
  try {
    await open();
    assert.deepEqual(await received(), []);
    await choose(cell);
    await selected({ ...address, kind: "cell", columnId: "انجام" });
    await expect(checkbox).not.toHaveClass(/\bchecked\b/);
    if (mobile) {
      await open();
      await choose(row);
    } else {
      const score = database.locator('[data-testid="number"]').first();
      await expect(score).toContainText("10");
      await score.click();
      await page.keyboard.press("/");
      await expect(score).toContainText("10");
      await expect(row).toBeVisible();
      await expect(
        page.locator("affine-menu .affine-menu-search").first(),
      ).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(row.locator(".affine-menu-button")).toHaveClass(
        /\bfocused\b/,
      );
      await page.keyboard.press("Enter");
    }
    await selected({ ...address, kind: "row" });
    if (!readOnly) {
      await open();
      await choose(finish);
      await selected({ ...address, kind: "cell", columnId: "انجام" });
      await expect(checkbox).toHaveClass(/\bchecked\b/);
    }
    await stop();
    await expect(database.locator(".data-view-more-actions")).toHaveCount(0);
    if (!mobile) {
      await checkbox.click({ button: "right" });
      await expect(item("Expand Row")).toBeVisible();
      await expect(row).toHaveCount(0);
      await expect(cell).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
    assert.deepEqual(await received(), expected);
  } finally {
    await stop();
  }
  console.log(
    "Verified native database menu targets, write state and disposal",
    { mobile, cloud, fa, readOnly },
  );
}
