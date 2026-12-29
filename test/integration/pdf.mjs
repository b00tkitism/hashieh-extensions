import assert from "node:assert/strict";

/** An actual PDFium page, embedded preview and native viewer on the same note. */
export async function testPDF(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  assert(await page.evaluate(() => capabilityFixture.pdfSupported()));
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
  const data = await page.evaluate(() => capabilityFixture.newPDFPage());
  const { id, blockId, sourceId } = data;
  if (cloud) await ready([id]);
  const timeout = 24000;
  const choose = (button) => (mobile ? touch(button) : button.click());
  const views = () =>
    page.evaluate(
      ({ id, blockId }) => capabilityFixture.pdfViews(id, blockId),
      data,
    );
  const current = async (kind) =>
    (await views()).find((view) => view.kind === kind);
  const target = ({ viewerId }, page = 0) => ({ viewerId, page, blockId });
  const reveal = (at, region) =>
    page.evaluate(
      ({ id, at, region }) => capabilityFixture.pdfReveal(id, at, region),
      { id, at, region },
    );
  const read = (at) =>
    page.evaluate(({ id, at }) => capabilityFixture.pdfAnnotations(id, at), {
      id,
      at,
    });
  const viewer = page.getByTestId("pdf-viewer");
  const open = async () => {
    await page.evaluate(
      ({ id, blockId }) => capabilityFixture.pdfOpen(id, blockId),
      data,
    );
    await expect(viewer).toBeVisible({ timeout });
    await expect
      .poll(async () => (await current("viewer"))?.pageCount, { timeout })
      .toBe(3);
    return current("viewer");
  };
  const close = async () => {
    await choose(
      page
        .locator('[data-testid="peek-view-control"][data-action-name="close"]')
        .first(),
    );
    await expect(viewer).toHaveCount(0, { timeout });
  };
  const block = page
    .locator('editor-host [data-block-id="' + blockId + '"]')
    .first();
  await page.evaluate((id) => capabilityFixture.goToNote(id), id);
  await expect(block).toBeVisible({ timeout });
  await block.scrollIntoViewIfNeeded();
  await expect
    .poll(async () => (await current("embedded"))?.pageCount, { timeout })
    .toBe(3);
  const embedded = await current("embedded");
  assert.equal(embedded.blobId, sourceId);
  assert.equal(embedded.selection, null);
  assert.equal(embedded.textLayer, "unavailable");
  assert.equal((await reveal(target(embedded, 1))).page, 1);
  await expect(
    block.locator('[data-affine-pdf-annotations="1"]'),
  ).toBeVisible();
  assert.equal((await reveal(target(embedded))).page, 0);

  const full = await open();
  assert.notEqual(full.viewerId, embedded.viewerId);
  assert.equal(full.blobId, sourceId);
  assert.deepEqual([full.width, full.height], [480, 640]);
  assert(full.visible.width > 0 && full.visible.height > 0);
  const at = target(full);
  const layer = viewer
    .locator('[data-affine-pdf-text="ready"]')
    .filter({ hasText: "Native PDF selection" });
  await expect(layer).toBeVisible({ timeout });
  await expect(layer).toHaveAttribute("role", "document");
  await expect(layer).toHaveAccessibleName(/.+/);
  if (mobile) {
    // Programmatic native range in the test driver. Touch the actual annotation
    // controls below without an emulated keyboard or a forced click.
    await layer.evaluate((element) =>
      element.ownerDocument.getSelection().selectAllChildren(element),
    );
  } else {
    await layer.focus();
    await page.keyboard.press("Control+a");
  }
  await expect
    .poll(async () => (await current("viewer"))?.selection?.text, { timeout })
    .toBe("Native PDF selection");
  const selected = await current("viewer");
  assert.equal(selected.page, 0);
  assert.equal(selected.textLayer, "ready");
  const { region } = selected.selection;
  assert(region.x >= 0 && region.x < 70 && region.y > 100 && region.y < 200);
  assert(
    region.width > 100 && region.height > 5 && region.x + region.width <= 480,
  );
  const text = fa ? "بررسی این بخش" : "Review this passage";
  const add = () =>
    page.evaluate(
      ({ id, at, region, text }) =>
        capabilityFixture.pdfAdd(id, at, region, text),
      { id, at, region, text },
    );
  const saved = await add();
  assert.deepEqual(await add(), saved);
  assert.deepEqual(await read(at), [saved]);
  const marker = viewer.locator('[data-pdf-highlight="passage"]');
  await expect(marker).toBeVisible({ timeout });
  const summary = viewer.locator("[data-pdf-notes] summary");
  await expect(summary).toHaveAccessibleName(/.+/);
  if (mobile) await touch(summary);
  else await summary.press("Enter");
  await expect(viewer.getByRole("note")).toContainText(text);
  if (mobile) await touch(summary);
  else await page.keyboard.press("Escape");
  await expect(viewer.getByRole("note")).toHaveCount(0);

  assert.equal((await reveal(target(full, 1), region)).page, 1);
  await expect(
    viewer.locator('[data-affine-pdf-annotations="1"] [data-pdf-region]'),
  ).toBeVisible();
  const second = viewer
    .locator('[data-affine-pdf-text="ready"]')
    .filter({ hasText: "Second page reference" });
  await expect(second).toBeVisible({ timeout });
  assert.deepEqual(await read(target(full, 1)), []);
  assert.equal((await reveal(target(full, 2))).page, 2);
  await expect(
    viewer.locator('[data-affine-pdf-text="unavailable"]'),
  ).toHaveCount(1, { timeout });
  const blank = await reveal(target(full, 2));
  assert.equal(blank.textLayer, "unavailable");
  assert.equal(blank.selection, null);
  await close();

  await expect
    .poll(async () => (await current("embedded"))?.pageCount, { timeout })
    .toBe(3);
  await expect(block.locator('[data-pdf-highlight="passage"]')).toBeVisible({
    timeout,
  });
  const stale = await page.evaluate(
    ({ id, at }) =>
      capabilityFixture.pdfAnnotations(id, at).then(
        () => null,
        (error) => error.code,
      ),
    { id, at },
  );
  assert.equal(stale, "stale");
  const reopened = await open();
  assert.notEqual(reopened.viewerId, full.viewerId);
  const again = target(reopened);
  assert.deepEqual(await read(again), [saved]);
  await expect(marker).toBeVisible({ timeout });
  const remove = () =>
    page.evaluate(
      ({ id, at, saved }) => capabilityFixture.pdfRemove(id, at, saved),
      { id, at: again, saved },
    );
  assert.equal((await remove()).status, "removed");
  assert.equal((await remove()).status, "absent");
  await expect(marker).toHaveCount(0);
  assert.deepEqual(await read(again), []);
  await close();
  await expect(block.locator("[data-pdf-notes]")).toHaveCount(0);
}
