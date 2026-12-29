import assert from "node:assert/strict";
export async function testRecordDrafts(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const cloud = await page.evaluate(
    () => capabilityFixture.workspace().kind === "cloud",
  );
  const first = await page.evaluate(() =>
    capabilityFixture.prepareRecordDrafts(),
  );
  if (!cloud) {
    assert.equal(first, "unavailable");
    return;
  }
  const saved = await page.evaluate(async () => {
    const initial = Object.getOwnPropertyDescriptor(navigator, "onLine");
    Object.defineProperty(navigator, "onLine", {
      value: false,
      configurable: true,
    });
    try {
      return await capabilityFixture.queueOfflineDrafts();
    } finally {
      if (initial) Object.defineProperty(navigator, "onLine", initial);
      else Reflect.deleteProperty(navigator, "onLine");
    }
  });
  assert.equal(saved.recover, "offline");
  assert.equal(saved.submit, "offline");
  assert.equal(saved.items.length, 3);
  for (const item of saved.items) {
    assert.deepEqual(Object.keys(item).sort(), ["createdAt", "state", "token"]);
    assert.equal(item.state, "pending");
    assert.deepEqual(
      saved.list.find((d) => d.token === item.token),
      item,
    );
  }
  const restored = await page.evaluate(() =>
    capabilityFixture.restoredDrafts(),
  );
  assert.equal(restored.stale.code, "stale", JSON.stringify(restored));
  assert.equal(restored.rejected.code, "invalid", JSON.stringify(restored));
  assert.deepEqual(restored.state, ["pending", "conflict", "blocked"]);
  assert.equal(restored.current, "پیش‌نویس");
  assert.equal(restored.proposed, "offline change");
  assert.equal(restored.title, "ویرایش ذخیره‌شده");
  const review = async (index, discard, accept) => {
    await page.evaluate(
      ({ index, discard }) =>
        capabilityFixture.startDraftDecision(index, discard),
      { index, discard },
    );
    const modal = page.getByRole("alertdialog", {
      name: discard
        ? fa
          ? "این پیش‌نویس کنار گذاشته شود؟"
          : "Discard this draft?"
        : fa
          ? "همه تغییرات رکوردها با هم اعمال شوند؟"
          : "Apply all record changes together?",
      exact: true,
    });
    await expect(modal).toBeVisible({ timeout: 20000 });
    await expect(modal).toContainText(
      discard ? saved.items[index].token : first,
    );
    if (!discard) await expect(modal).toContainText("ویرایش ذخیره‌شده");
    const button = accept
      ? modal.getByRole("button", {
          name: discard
            ? fa
              ? "حذف پیش‌نویس"
              : "Discard draft"
            : fa
              ? "اعمال همه تغییرات"
              : "Apply all changes",
          exact: true,
        })
      : modal.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else await button.press("Enter");
    await expect(modal).toHaveCount(0);
    return page.evaluate(() => capabilityFixture.finishDraftDecision());
  };
  assert.equal(await review(0, false, false), "cancelled");
  assert.equal((await review(0, false, true)).status, "committed");
  assert.equal(await review(1, true, false), "cancelled");
  assert.equal(await review(1, true, true), "discarded");
  assert.equal(await review(2, true, true), "discarded");
  assert.deepEqual(
    await page.evaluate(() => capabilityFixture.finalDraftState()),
    { remaining: 0, title: "ویرایش ذخیره‌شده" },
  );
  console.log(
    "offline drafts, reconnect validation, conflict recovery and reviewed discard",
  );
}
