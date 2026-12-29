import assert from "node:assert/strict";

export async function testRecordViews(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const { cloud, enabled } = await page.evaluate(() =>
    capabilityFixture.seedRecordViews(),
  );
  assert(enabled);
  const list = () => page.evaluate(() => capabilityFixture.listRecordViews());
  const open = (view, prior) =>
    page.evaluate(
      ({ view, prior }) =>
        capabilityFixture
          .openRecordView(view.link, view.version, prior?.next, prior?.snapshot)
          .catch((error) => error.code),
      { view, prior },
    );
  const get = (link) =>
    page.evaluate(
      (link) =>
        capabilityFixture.readRecordView(link).catch((error) => error.code),
      link,
    );
  const result = () => page.evaluate(() => window.recordViewResult);
  const labels = fa
    ? {
        title: "بازبینی نمای ذخیره‌شدهٔ رکوردها",
        save: "ذخیرهٔ نما",
        remove: "حذف نما",
        private: "خصوصی برای این حساب",
        shared: "مشترک با اعضای مجاز فضای کاری",
      }
    : {
        title: "Review saved record view",
        save: "Save view",
        remove: "Remove view",
        private: "Private to this account",
        shared: "Shared with authorized workspace members",
      };
  async function review(shared, action, accept = true) {
    await page.evaluate(
      ({ shared, action }) => {
        window.recordViewDone = false;
        window.recordViewResult = (
          action === "remove"
            ? capabilityFixture.removeRecordView()
            : capabilityFixture.saveRecordView(shared, action === "update")
        )
          .catch((error) => ({
            code: error.code ?? error.name,
            message: error.message,
          }))
          .finally(() => {
            window.recordViewDone = true;
          });
      },
      { shared, action },
    );
    await page.waitForFunction(
      () =>
        window.recordViewDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 45000 },
    );
    if (await page.evaluate(() => window.recordViewDone))
      assert.fail(
        action + " finished before review " + JSON.stringify(await result()),
      );
    const dialog = page.getByRole("alertdialog", {
      name: labels.title,
      exact: true,
    });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    await expect(dialog).toContainText("sample");
    await expect(dialog).toContainText(shared ? labels.shared : labels.private);
    await expect(dialog).toContainText(
      action === "remove" || action === "update"
        ? "Updated · جدید"
        : shared
          ? "Shared · تیم"
          : "Personal · من",
    );
    if (action === "update")
      await expect(dialog).toContainText(
        shared ? "Shared · تیم" : "Personal · من",
      );
    if (shared) await expect(dialog).toContainText("groupBy");
    const button = accept
      ? dialog.getByRole("button", {
          name: action === "remove" ? labels.remove : labels.save,
          exact: true,
        })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0, { timeout: 25000 });
    const response = await result();
    assert(!response?.code, JSON.stringify(response));
    return response;
  }

  const original = await list();
  assert.equal(await review(false, "save", false), "cancelled");
  assert.deepEqual(await list(), original);
  for (const shared of cloud ? [false, true] : [false]) {
    const created = await review(shared, "save");
    const { link, definition } = created;
    assert.equal(definition.visibility, shared ? "shared" : "private");
    assert.equal(definition.layout, shared ? "board" : "cards");
    assert.deepEqual(await get(link), definition);
    assert.deepEqual(
      (await list()).find((view) => view.link === link),
      created,
    );
    const first = await open(created);
    assert.deepEqual(first.view, created);
    assert.equal(first.page.items.length, 1);
    assert(!("code" in first.page.items[0].values));
    assert(!("amount" in first.page.items[0].values));
    const next = await open(created, first.page);
    assert.notEqual(first.page.items[0].id, next.page.items[0].id);
    if (shared) {
      assert.equal(first.page.total, 2);
      assert.equal(first.page.items[0].values.color, "blue");
      assert.equal(next.page.items[0].values.color, "green");
      assert.equal(first.page.measures.sum, 39);
      assert.equal(first.page.groups.length, 2);
    }
    const updated = await review(shared, "update");
    assert.equal(updated.link, link);
    assert.notEqual(updated.version, created.version);
    assert.equal(await open(created), "stale");
    assert.deepEqual(await get(link), updated.definition);
    assert.equal(await review(shared, "remove"), "removed");
    assert.equal(await get(link), "not_found");
    assert.deepEqual(await list(), original);
  }
  console.log(
    "saved record views",
    mobile ? "mobile" : "desktop",
    fa ? "fa" : "en",
    cloud ? "cloud" : "local",
  );
}
