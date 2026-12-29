import assert from "node:assert/strict";

export async function testNativePreviews(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  assert(
    await page.evaluate(() => capabilityFixture.nativePreviewsSupported()),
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
  const data = await page.evaluate(() => capabilityFixture.newPreviewPages());
  const { source, sourceBlock, docId, blockId, key } = data;
  if (cloud) await ready([source, docId]);
  const save = (text) =>
    page.evaluate(
      ({ docId, blockId, text }) =>
        capabilityFixture.savePreviewRecord(docId, blockId, text),
      { docId, blockId, text },
    );
  const text = "مصون · <a href='/all'>Private</a>";
  await save(text);
  await page.evaluate(() => capabilityFixture.registerPreviewProvider());
  await page.evaluate((source) => capabilityFixture.goToNote(source), source);
  const timeout = 24000;
  const origin = page
    .locator("editor-host")
    .filter({ hasText: "Keep my place" })
    .first();
  await expect(origin).toBeVisible({ timeout });
  const instances = () =>
    page.evaluate(() => capabilityFixture.readInstances());
  const original = async () =>
    (await instances()).find(
      (item) => item.ready && item.role === "editor" && item.docId === source,
    );
  await expect
    .poll(async () => !!(await original())?.active, { timeout })
    .toBe(true);
  const initial = await original();
  const note = { kind: "note", docId };
  const block = { kind: "block", docId, blockId };
  const record = { kind: "record", docId, blockId, key };
  const modal = page.getByTestId("peek-view-modal");
  const title = fa
    ? {
        note: "پیش‌نمایش یادداشت",
        block: "پیش‌نمایش بلوک",
        record: "پیش‌نمایش رکورد",
      }
    : {
        note: "Note preview",
        block: "Block preview",
        record: "Record preview",
      };
  const close = page
    .locator('[data-testid="peek-view-control"][data-action-name="close"]')
    .first();
  const status = () => page.evaluate(() => capabilityFixture.previewStatus());
  const request = (target) =>
    page.evaluate(
      (target) => capabilityFixture.requestNativePreview(target),
      target,
    );
  const show = async (target) => {
    const id = await request(target);
    assert(id);
    await expect(modal).toBeVisible({ timeout });
    await expect(modal).toHaveAccessibleName(title[target.kind]);
    await expect(close).toHaveAttribute("aria-label", fa ? "بستن" : "Close");
    if (target.kind !== "record") {
      await expect
        .poll(
          async () =>
            (await instances()).find(
              (item) =>
                item.role === "peek" &&
                item.docId === target.docId &&
                item.ready,
            )?.readonly,
          { timeout },
        )
        .toBe(true);
      assert.equal((await original())?.readonly, initial.readonly);
    }
    return id;
  };
  const events = [];
  const dismissed = async (id, reason) => {
    events.push({ id, reason });
    await expect
      .poll(async () => (await status()).events, { timeout })
      .toEqual(events);
    await expect(modal).toHaveCount(0, { timeout });
    await expect(origin).toBeVisible({ timeout });
    await expect
      .poll(async () => (await original())?.active, { timeout })
      .toBe(true);
    const restored = await original();
    assert.equal(restored.instanceId, initial.instanceId);
    assert.equal(restored.readonly, initial.readonly);
  };
  try {
    const first = await show(note);
    await expect(
      modal.getByText("First preview line", { exact: true }).first(),
    ).toBeVisible();
    assert.equal(
      await page.evaluate(
        (target) =>
          capabilityFixture.requestNativePreview(target).then(
            () => "ok",
            (e) => e.code,
          ),
        record,
      ),
      "busy",
    );
    assert.equal((await status()).delivered, 0);
    if (mobile) await touch(close);
    else await page.keyboard.press("Escape");
    await dismissed(first, "dismissed");

    const second = await show(block);
    assert.notEqual(first, second);
    const destination = modal
      .locator('[data-block-id="' + blockId + '"]')
      .first();
    await expect(destination).toBeInViewport({ timeout });
    await expect(destination).toContainText("این بلوک · Destination");
    await page.evaluate(() => capabilityFixture.abortNativePreview());
    await dismissed(second, "cancelled");

    const third = await show(record);
    const card = modal.locator("article[data-plugin-record-preview]");
    await expect(card).toHaveAccessibleName(title.record);
    await expect(card.locator("h2")).toHaveText("پیش‌نمایش · Example");
    await expect(card.locator("h2")).toHaveCSS("direction", "rtl");
    await expect(card.locator("p")).toHaveText(text);
    await expect(card.locator("a")).toHaveCount(0);
    await expect(card.locator("dt")).toHaveText("مرحله");
    await expect(card.locator("dd")).toHaveText("Review");
    await save("به‌روز");
    await dismissed(third, "changed");
    assert.equal((await status()).released, 1);
    const fourth = await show(record);
    await expect(card.locator("p")).toHaveText("به‌روز");
    await page.evaluate(() => {
      capabilityFixture.closeNativePreview();
      capabilityFixture.closeNativePreview();
    });
    await dismissed(fourth, "cancelled");
    assert.deepEqual(await status(), { events, delivered: 2, released: 2 });
    // Opening the same live document must not switch its original store to
    // read-only or change its selection and undo history.
    const line = origin
      .locator('[data-block-id="' + sourceBlock + '"] rich-text')
      .first();
    const setRange = (offset, length) =>
      page.evaluate(
        ({ source, sourceBlock, offset, length }) =>
          capabilityFixture.previewRange(source, sourceBlock, offset, length),
        { source, sourceBlock, offset, length },
      );
    const selected = () =>
      page.evaluate(() => [
        capabilityFixture.selection()?.selected,
        getSelection()?.toString(),
      ]);
    if (!mobile) {
      await line.click();
      await setRange("Keep my place".length, 0);
      await expect
        .poll(() => page.evaluate(() => capabilityFixture.selection()?.offset))
        .toBe("Keep my place".length);
      await page.keyboard.type("!");
      await expect(line).toContainText("Keep my place!");
      await setRange(0, 4);
      await expect.poll(selected).toEqual(["Keep", "Keep"]);
    }
    const same = await show({ kind: "note", docId: source });
    if (mobile) await touch(close);
    else await page.keyboard.press("Escape");
    await dismissed(same, "dismissed");
    if (!mobile) {
      await expect.poll(selected).toEqual(["Keep", "Keep"]);
      for (const dismiss of ["abortNativePreview", "closeNativePreview"]) {
        const repeated = await show({ kind: "note", docId: source });
        await page.evaluate((method) => capabilityFixture[method](), dismiss);
        await dismissed(repeated, "cancelled");
        await expect.poll(selected).toEqual(["Keep", "Keep"]);
      }
      await line.click();
      await page.keyboard.press("Control+z");
      await expect(line).toHaveText("Keep my place");
      await page.keyboard.press("Control+y");
      await expect(line).toContainText("Keep my place!");
    }
  } finally {
    await page.evaluate(() => capabilityFixture.disposePreviews());
  }
}
