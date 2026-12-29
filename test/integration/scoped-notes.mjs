import assert from "node:assert/strict";

export async function testScopedNotes(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const wait = { timeout: 30000 };
  const press = async (target) => {
    await expect(target).toBeVisible(wait);
    await target.scrollIntoViewIfNeeded();
    if (mobile) await touch(target);
    else {
      await target.focus();
      await page.keyboard.press("Enter");
    }
  };
  await expect
    .poll(
      () =>
        page.evaluate(() => globalThis.scopedNotesFixture?.info().supported),
      wait,
    )
    .toBe(true);
  const info = await page.evaluate(() => scopedNotesFixture.info());
  assert.equal(info.id, "org.example.scoped-notes");
  assert.equal(info.allowed, true);
  assert.deepEqual(info.api, [
    "commands",
    "env",
    "permissions",
    "plugin",
    "scopedNotes",
    "signal",
  ]);
  const ws = await page.evaluate(() => capabilityFixture.workspace());
  const ready = (ids) =>
    expect
      .poll(
        () =>
          page.evaluate((keys) => capabilityFixture.containsNotes(keys), ids),
        wait,
      )
      .toBe(true);
  if (ws.kind === "cloud") await ready([]);
  const { id, other } = await page.evaluate(() =>
    capabilityFixture.newRichParagraph(),
  );
  if (ws.kind === "cloud") await ready([id, other]);
  await page.evaluate((key) => capabilityFixture.goToNote(key), id);
  await expect
    .poll(
      () => page.evaluate(() => capabilityFixture.workspace().activeDocId),
      wait,
    )
    .toBe(id);
  const begin = (scope, actions = ["read"]) =>
    page.evaluate(
      ([scope, actions]) => {
        globalThis.scopedPending = scopedNotesFixture
          .ask(scope, actions)
          .catch((error) => ({
            code: error.code ?? error.name,
            message: error.message,
          }));
      },
      [scope, actions],
    );
  const pending = () => page.evaluate(() => globalThis.scopedPending);
  const read = (key) =>
    page.evaluate(
      (key) =>
        scopedNotesFixture
          .read(key)
          .catch((error) => ({ code: error.code ?? error.name })),
      key,
    );
  const review = page.getByRole("alertdialog", {
    name: fa
      ? "دسترسی به این یادداشت‌ها مجاز است؟"
      : "Allow access to these notes?",
  });
  const approve = async (scope, key) => {
    await expect(review).toBeVisible(wait);
    await expect(review).toContainText(info.id);
    await expect(review).toContainText(ws.id);
    if (key) await expect(review).toContainText(key);
    await press(
      review.getByRole("button", {
        name: fa ? "اجازه برای ۱۵ دقیقه" : "Allow for 15 minutes",
        exact: true,
      }),
    );
    const answer = await pending();
    assert.equal(answer?.scope, scope, JSON.stringify(answer));
    assert.equal(answer.workspaceId, ws.id);
    assert.equal(answer.ended, false);
    assert.ok(answer.expiresAt > Date.now());
    return answer;
  };
  const root = mobile
    ? page
        .getByRole("dialog")
        .filter({ has: page.locator("[data-settings-target]") })
    : page.getByTestId("setting-modal");
  try {
    await begin("workspace");
    await expect(review).toBeVisible(wait);
    if (mobile) await press(review.locator(".ext-close"));
    else await page.keyboard.press("Escape");
    assert.equal(await pending(), null);

    await begin("current", ["read", "write"]);
    await expect(review).toContainText("رنگ‌ها", wait);
    const approved = await approve("current", id);
    assert.deepEqual(approved.actions, ["read", "write"]);
    const first = await read(id);
    assert.equal(first.title, "رنگ‌ها");
    assert.equal(first.workspaceId, ws.id);
    assert.ok(first.text.includes("First 🌱 سپس پایان"));
    assert.equal(first.truncated, false);
    assert.equal((await read(other)).code, "permission_denied");
    const append = () =>
      page.evaluate(
        ([id, version]) =>
          scopedNotesFixture
            .append(id, version, "Approved · تایید شد")
            .catch((error) => ({
              code: error.code ?? error.name,
              message: error.message,
            })),
        [id, first.version],
      );
    assert.deepEqual(await append(), { status: "saved" });
    assert.equal((await append()).code, "stale");
    const after = await read(id);
    assert.equal(after.text.split("Approved · تایید شد").length, 2);
    await page.evaluate(() => scopedNotesFixture.end());

    await begin("selected");
    const picker = page.locator('[data-note-selection="selected"]');
    await expect(picker).toBeVisible(wait);
    await picker.locator('input[type="search"]').fill(other);
    const option = picker.locator('[data-scope-choice="' + other + '"]');
    await press(option);
    await expect(option).toHaveAttribute("aria-pressed", "true", wait);
    await press(picker.locator("[data-review-notes]"));
    await approve("selected", other);
    const result = await page.evaluate(() => scopedNotesFixture.list(1));
    assert.deepEqual(result.items, [
      { workspaceId: ws.id, id: other, title: "Another page" },
    ]);
    assert.equal(result.next, undefined);
    assert.equal((await read(other)).text, "Outside the paragraph");
    assert.equal((await read(id)).code, "permission_denied");
    assert.deepEqual(
      await page.evaluate(() =>
        capabilityFixture.openSettingsPage({ page: "extensions" }),
      ),
      { status: "opened" },
    );
    const row = root.locator('article[data-plugin="org.example.scoped-notes"]');
    const expand = row.locator(".ext-summary button[aria-expanded]");
    await expect(expand).toBeVisible(wait);
    if ((await expand.getAttribute("aria-expanded")) === "false")
      await press(expand);
    const active = row.locator("[data-active-note-scope]");
    await expect(active).toContainText(
      fa ? "یادداشت‌های انتخاب‌شده" : "Selected notes",
      wait,
    );
    await press(active.getByRole("button"));
    await expect(active).toHaveCount(0, wait);
    assert.equal(
      await page.evaluate(() => scopedNotesFixture.details().ended),
      true,
    );
    assert.ok((await read(other)).code);
  } finally {
    await page.evaluate(() => {
      scopedNotesFixture.abort();
      scopedNotesFixture.end();
      Reflect.deleteProperty(globalThis, "scopedPending");
    });
    if (await root.count()) {
      if (mobile) await press(root.getByTestId("page-header-back"));
      else await page.keyboard.press("Escape");
      await expect(root).toHaveCount(0, wait);
    }
  }
}
