import assert from "node:assert/strict";

export async function testMobileActions(
  page,
  expect,
  mobile,
  fa,
  touch = (node) => node.tap(),
) {
  assert(await page.evaluate(() => capabilityFixture.mobileActionsSupported()));
  const workspace = await page.evaluate(() => capabilityFixture.workspace());
  const cloud = workspace.kind === "cloud";
  const timeout = 22000;
  const ready = (ids) =>
    expect
      .poll(
        () => page.evaluate((ids) => capabilityFixture.containsNotes(ids), ids),
        { timeout: 30000 },
      )
      .toBe(true);
  if (cloud) await ready([]);
  const result = await page.evaluate(
    (fa) => capabilityFixture.mountMobileActions(fa),
    fa,
  );
  if (!mobile) {
    assert.equal(result, "unavailable");
    await expect(page.locator("[data-mobile-action]")).toHaveCount(0);
    return;
  }
  assert.equal(result, "registered");
  const trigger = (surface) =>
    page.locator('[data-mobile-actions="' + surface + '"]:visible').first();
  const item = (id) =>
    page.locator('[data-mobile-action$=":' + id + '"]:visible').first();
  const state = () =>
    page.evaluate(() => capabilityFixture.mobileActionState());
  const count = (n) =>
    expect.poll(async () => (await state()).calls.length, { timeout }).toBe(n);
  const target = (surface) => ({ surface, workspaceId: workspace.id });
  try {
    await page.evaluate(() =>
      capabilityFixture.workbenchRoute({ kind: "all" }),
    );
    const appTabs = page.locator("#app-tabs:visible");
    await expect(appTabs).toBeVisible({ timeout });
    await touch(appTabs.locator('[role="tab"][aria-label="home"]'));
    await expect(item("browse")).toContainText(
      fa ? "همه اسناد" : "Browse notes",
      { timeout },
    );
    await item("browse").scrollIntoViewIfNeeded();
    await touch(item("browse"));
    await count(1);
    assert.deepEqual((await state()).calls[0], target("navigation"));
    await expect(
      page
        .locator("header [data-active=true]")
        .filter({ hasText: /^docs$/i })
        .first(),
    ).toBeVisible({ timeout });
    await expect(
      appTabs.locator('[role="tab"][aria-label="New Page"]'),
    ).toBeVisible();
    const create = trigger("quick-create");
    await create.press("Enter");
    await expect(item("draft")).toContainText(
      fa ? "یادداشت تازه" : "Create a draft",
    );
    await page.keyboard.press("Escape");
    await expect(item("draft")).toBeHidden();
    await count(1);
    await touch(create);
    await touch(item("draft"));
    await count(2);
    const { created, calls } = await state();
    assert.deepEqual(calls[1], target("quick-create"));
    const { id, blockId } = created;
    if (cloud) await ready([id]);
    const line = page
      .locator('editor-host [data-block-id="' + blockId + '"] rich-text')
      .first();
    await expect(line).toContainText("Mobile · همراه", { timeout });
    await touch(trigger("share"));
    if (cloud)
      await expect(
        page.getByTestId("share-menu-copy-link-button").first(),
      ).toBeVisible({ timeout });
    await expect(item("check")).toContainText(
      fa ? "بازبینی اشتراک" : "Review sharing",
    );
    await touch(item("check"));
    await count(3);
    assert.deepEqual((await state()).calls[2], {
      ...target("share"),
      docId: id,
    });
    await expect(trigger("selection")).toBeHidden();
    await touch(line);
    await expect
      .poll(() => page.evaluate(() => capabilityFixture.selection()?.id), {
        timeout,
      })
      .toBe(blockId);
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await page.evaluate(() => capabilityFixture.setMobileSelection());
    await expect(trigger("selection")).toBeVisible({ timeout });
    await expect
      .poll(
        () =>
          trigger("selection").evaluate((button) => {
            const header = button.closest("header");
            const sections = header?.querySelectorAll(":scope > section");
            if (sections?.length !== 3) return false;
            const [prefix, title, suffix] = Array.from(sections, (section) =>
              section.getBoundingClientRect(),
            );
            return [prefix, suffix].every(
              (side) =>
                side.right <= title.left + 1 || side.left >= title.right - 1,
            );
          }),
        { timeout },
      )
      .toBe(true);
    await touch(trigger("selection"));
    await expect(item("capture")).toContainText(
      fa ? "موقعیت انتخاب" : "Selected position",
    );
    await touch(item("capture"));
    await count(4);
    const chosen = (await state()).calls[3];
    assert.equal(chosen.places.length, 1);
    const { revision } = chosen.places[0];
    assert.ok(revision);
    assert.deepEqual(chosen, {
      ...target("selection"),
      docId: id,
      places: [{ id: blockId, kind: "text", offset: 0, length: 6, revision }],
    });
    await expect(line).toContainText("Mobile · همراه");
  } finally {
    await page.evaluate(() => capabilityFixture.closeMobileActions());
  }
  await expect(page.locator("[data-mobile-action]:visible")).toHaveCount(0);
  await expect(trigger("selection")).toBeHidden();
  await expect(trigger("quick-create")).toBeHidden();
  if (!cloud) await expect(trigger("share")).toBeHidden();
  // Home uses an inactive React subtree while a note is visible. Verify
  // disposal on the next real activation too, including the cached shortcut.
  await page.evaluate(() => capabilityFixture.workbenchRoute({ kind: "all" }));
  const tabs = page.locator("#app-tabs:visible");
  await expect(tabs).toBeVisible({ timeout });
  await touch(tabs.locator('[role="tab"][aria-label="home"]'));
  await expect(
    page.locator('[data-testid="settings-button"]:visible').first(),
  ).toBeVisible({ timeout });
  await expect(page.locator("[data-mobile-action]")).toHaveCount(0);
  await expect(trigger("quick-create")).toBeHidden();
}
