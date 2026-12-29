import assert from "node:assert/strict";

export async function testSidebarTree(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  assert(await page.evaluate(() => capabilityFixture.sidebarTreeSupported()));
  const workspace = await page.evaluate(() => capabilityFixture.workspace());
  const cloud = workspace.kind === "cloud";
  const ready = (ids) =>
    expect
      .poll(
        () => page.evaluate((ids) => capabilityFixture.containsNotes(ids), ids),
        { timeout: 30000 },
      )
      .toBe(true);
  if (cloud) await ready([]);
  const id = await page.evaluate(() => capabilityFixture.newSidebarNote());
  if (cloud) await ready([id]);
  const start = async () => {
    await page.evaluate((id) => capabilityFixture.goToNote(id), id);
    await expect(
      page
        .locator("editor-host")
        .filter({ hasText: "A note for the sidebar" })
        .first(),
    ).toBeVisible({ timeout: 24000 });
  };
  await start();
  const openSidebar = (visible) =>
    page.evaluate(
      (visible) => capabilityFixture.workbenchSidebar("navigation", visible),
      visible,
    );
  const initial =
    mobile ||
    (await page.evaluate(() => capabilityFixture.workbenchLayout())).navigation;
  if (!initial) await openSidebar(true);
  const sheet = page.locator("dialog[data-plugin-sheet]");
  const tree = page.locator('nav[data-sidebar-tree="project"]');
  const group = tree.locator('[data-tree-main="today"]');
  const review = tree.locator('[data-tree-main="review"]');
  const done = tree.locator('[data-tree-main="done"]');
  const picker = tree.locator("[data-tree-pick]");
  const extra = (item) =>
    tree.locator('[data-tree-item="' + item + '"] [data-tree-more]');
  const click = async (button) => {
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else await button.click();
  };
  const expected = [];
  const received = async (itemId, kind, additional = {}) => {
    expected.push({
      workspaceId: workspace.id,
      treeId: "project",
      itemId,
      kind,
      ...additional,
    });
    await expect
      .poll(() => page.evaluate(() => capabilityFixture.sidebarTreeEvents()), {
        timeout: 15000,
      })
      .toEqual(expected);
  };

  try {
    await page.evaluate(() => capabilityFixture.showSidebarTree());
    if (mobile) await click(page.locator("button.ext-launcher"));
    await expect(tree).toBeVisible();
    await expect(tree).toHaveAccessibleName(/Project · پروژه/);
    await expect(group.locator("svg")).toHaveCount(2);
    const rtl = await tree.evaluate(
      (el) => getComputedStyle(el).direction === "rtl",
    );
    assert.equal(rtl, fa);
    if ((await group.getAttribute("aria-expanded")) === "true")
      await click(group);
    await expect(group).toHaveAttribute("aria-expanded", "false");
    if (mobile) await click(group);
    else {
      await group.focus();
      const forward = rtl ? "ArrowLeft" : "ArrowRight";
      await page.keyboard.press(forward);
      await page.keyboard.press(forward);
      await expect(review).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(done).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await expect(review).toBeFocused();
      await page.keyboard.press(rtl ? "ArrowRight" : "ArrowLeft");
      await expect(group).toBeFocused();
      await picker.press("Space");
      await expect(tree.locator("[data-tree-drop]")).toHaveCount(1);
      await group.press(rtl ? "ArrowRight" : "ArrowLeft");
      await expect(review).toHaveCount(0);
      await expect(done).toBeVisible();
      await expect(tree.locator("[data-tree-drop]")).toHaveCount(0);
      await group.press(forward);
      await expect(picker).toHaveAttribute("aria-pressed", "false");
      await expect(tree.locator("[data-tree-drop]")).toHaveCount(0);
    }
    await expect(review).toBeVisible();
    await expect(review.locator(".ext-tree-badge")).toHaveText("باز");
    await expect(review.locator(".ext-tree-count")).toHaveText(/[3۳]/);
    await page.evaluate(() => capabilityFixture.updateSidebarTree(4));
    await expect(group).toHaveAttribute("aria-expanded", "true");
    await expect(review.locator(".ext-tree-count")).toHaveText(/[4۴]/);
    await page.evaluate(() => capabilityFixture.remountSidebarTree(5));
    await expect(group).toHaveAttribute("aria-expanded", "true");
    await expect(review.locator(".ext-tree-count")).toHaveText(/[5۵]/);
    if (mobile) await click(review);
    else await review.press("Enter");
    await received("review", "open");

    await click(extra("review"));
    await click(tree.getByText("Mark item · نشان", { exact: true }));
    await received("review", "action");
    await expect(extra("review")).toHaveAttribute("aria-expanded", "false");

    await expect(picker).toHaveAccessibleName(fa ? /برداشتن/ : /Pick up/);
    if (mobile) await click(picker);
    else await picker.press("Space");
    const drop = tree.locator("[data-tree-drop]");
    await expect(drop).toHaveAccessibleName(fa ? /رها کردن/ : /Drop here/);
    if (mobile) await click(tree.locator(".ext-tree-status button"));
    else await page.keyboard.press("Escape");
    await expect(drop).toHaveCount(0);
    if (mobile) await click(picker);
    else await picker.press("Enter");
    if (mobile) await click(drop);
    else await drop.press("Enter");
    await received("done", "drop", { sourceId: "review" });

    await click(extra("done"));
    const note = tree.locator("[data-tree-note]");
    await expect(note).toBeEnabled();
    await expect(note).toHaveAccessibleName(
      fa ? "استفاده از یادداشت فعلی" : "Use current note",
    );
    await click(note);
    await received("done", "note", { docId: id });
    if (!mobile) {
      await picker.dragTo(done);
      await received("done", "drop", { sourceId: "review" });
      await page.evaluate(() =>
        capabilityFixture.workbenchRoute({ kind: "all" }),
      );
      // The inline WorkbenchLink can have an empty layout box in WebKit.
      // Drag its visible native list item. The same link owns the drag.
      const row = page
        .locator('[data-testid="doc-list-item"][data-doc-id="' + id + '"] li')
        .filter({ visible: true })
        .first();
      await expect(row).toBeVisible({ timeout: 20000 });
      await row.dragTo(done);
      await received("done", "note", { docId: id });
      await start();
    }
    await click(group);
    await expect(review).toHaveCount(0);
    await page.evaluate(() => capabilityFixture.remountSidebarTree(6));
    await expect(group).toHaveAttribute("aria-expanded", "false");
  } finally {
    if (mobile && (await sheet.isVisible()))
      await click(sheet.locator("button.ext-close").first());
    await page.evaluate(() => capabilityFixture.stopSidebarTree());
    if (!initial) await openSidebar(false);
  }
  await expect(tree).toHaveCount(0);
}
