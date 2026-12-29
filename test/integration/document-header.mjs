import assert from "node:assert/strict";

export async function testDocumentHeader(
  page,
  expect,
  mobile,
  fa,
  touch = (node) => node.tap(),
) {
  assert(
    await page.evaluate(() => capabilityFixture.documentHeaderSupported()),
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
  const notes = await page.evaluate(
    (fa) => capabilityFixture.newHeaderNotes(fa),
    fa,
  );
  if (cloud) await ready([notes.parent, notes.id]);
  const active = () =>
    page.evaluate(() => capabilityFixture.workspace().activeDocId);
  await page.evaluate((id) => capabilityFixture.goToNote(id), notes.id);
  await expect.poll(active, { timeout: 20000 }).toBe(notes.id);
  const state = () =>
    page.evaluate(() => capabilityFixture.readDocumentHeader());
  const press = (node) => (mobile ? touch(node) : node.press("Enter"));
  const ui = page.locator(".ext-doc-header:visible").first();
  const trigger = ui.locator("[data-header-open]");
  const panel = ui.locator("dialog");
  const button = (id) => panel.locator('[data-header-control="' + id + '"]');
  const pin = button("pin");
  const rename = button("rename");
  const crumb = panel.locator('[data-header-crumb="' + notes.parent + '"]');
  const label = panel.locator(".ext-doc-status[role=status]");
  const timeout = 20000;
  const stable = async () => {
    await expect(pin).toHaveAttribute("aria-disabled", "false", { timeout });
  };
  try {
    await page.evaluate(
      ([notes, fa]) => capabilityFixture.mountDocumentHeader(notes, fa),
      [notes, fa],
    );
    await expect(trigger).toBeVisible({ timeout });
    await expect(page.locator(".ext-doc-header")).toHaveCount(1);
    await expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    if (mobile) {
      await expect(ui).toHaveAttribute("data-compact", "true");
      await expect(trigger).toHaveAttribute("aria-describedby", /.+/);
    }
    await press(trigger);
    await expect(panel).toBeVisible();
    await expect(label).toHaveText(fa ? "آماده" : "Ready");
    await expect(crumb).toHaveText(notes.parentTitle);
    await expect(pin).toHaveAttribute("aria-pressed", "false");
    await expect(button("blocked")).toBeDisabled();
    await stable();
    await press(pin);
    await expect(pin).toHaveAttribute("aria-pressed", "true", { timeout });
    await expect(label).toHaveText(fa ? "سنجاق شد" : "Pinned");
    await expect(label.locator("[data-tone=positive]")).toHaveCount(1);
    const before = await state();
    assert.equal(before.current.docId, notes.id);
    assert.deepEqual(before.invoked, ["pin"]);
    if (before.current.readOnly) await expect(rename).toBeDisabled();
    else {
      await stable();
      await expect(rename).toBeEnabled();
      await press(rename);
      await expect
        .poll(async () => (await state()).title, { timeout })
        .toBe(notes.renamed);
      await expect(rename).toBeDisabled({ timeout });
      // The title updates synchronously. The callback completes after the
      // host acknowledges the edit, which can span another render.
      await expect
        .poll(async () => (await state()).invoked, { timeout })
        .toEqual(["pin", "rename"]);
    }
    if (mobile) await touch(panel.locator("button").first());
    else await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    if (!mobile) await expect(trigger).toBeFocused();
    await page.evaluate(() => capabilityFixture.refreshDocumentHeader());
    await expect(trigger).toHaveAttribute("title", fa ? "به‌روز" : "Updated", {
      timeout,
    });
    await press(trigger);
    await stable();
    await expect(label).toHaveText(fa ? "به‌روز" : "Updated");
    await press(crumb);
    await expect.poll(active, { timeout }).toBe(notes.parent);
    await expect(ui).toBeHidden();
    // In-place toggles keep the dialog. Successful workbench navigation
    // must close it without blocking the new page behind a modal.
    await page.evaluate((id) => capabilityFixture.goToNote(id), notes.id);
    await expect(trigger).toBeVisible({ timeout });
    await press(trigger);
    await stable();
    await press(button("all"));
    const docs = mobile
      ? page
          .locator("header [data-active]")
          .filter({ hasText: /^docs$/i })
          .first()
      : page.getByTestId("workspace-docs-button").first();
    await expect(docs).toHaveAttribute("data-active", "true", { timeout });
    await expect(
      page.locator("dialog[data-plugin-document-header][open]"),
    ).toHaveCount(0);
  } finally {
    await page.evaluate(() => capabilityFixture.closeDocumentHeader());
  }
  await expect(page.locator(".ext-doc-header")).toHaveCount(0);
}
