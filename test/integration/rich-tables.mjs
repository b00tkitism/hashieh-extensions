import assert from "node:assert/strict";

/** Separate application checks. The public consumer receives only SDK values. */
export async function testRichTables(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  assert(await page.evaluate(() => capabilityFixture.tablesSupported()));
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
  const { id, blockId, other } = await page.evaluate(() =>
    capabilityFixture.newRichTable(),
  );
  if (cloud) await ready([id, other]);
  const open = async (key) => {
    await page.evaluate((key) => capabilityFixture.goToNote(key), key);
    await expect
      .poll(
        () => page.evaluate(() => capabilityFixture.workspace().activeDocId),
        { timeout: 16000 },
      )
      .toBe(key);
  };
  await open(id);
  const table = page
    .locator('editor-host [data-block-id="' + blockId + '"]')
    .first();
  await expect(table).toContainText("Second row", { timeout: 24000 });
  const rows = (cursor) =>
    page.evaluate(
      ([id, block, cursor]) => capabilityFixture.tableRows(id, block, cursor),
      [id, blockId, cursor],
    );
  const columns = () =>
    page.evaluate(
      ([id, block]) => capabilityFixture.tableColumns(id, block),
      [id, blockId],
    );
  const first = await rows();
  assert(first.nextCursor);
  const second = await rows(first.nextCursor);
  assert(!second.nextCursor);
  const [col, otherCol] = (await columns()).items;
  const row = first.items[0];
  const address = { blockId, rowId: row.id, columnId: col.id };
  const get = (fields = {}) =>
    page.evaluate(
      ([id, address]) => capabilityFixture.tableCell(id, address),
      [id, { ...address, ...fields }],
    );
  const change = (edit) =>
    page.evaluate(
      ([id, change]) =>
        capabilityFixture
          .changeTable(id, change)
          .catch((e) => ({ code: e.code })),
      [id, { blockId, ...edit }],
    );
  const update = async (edit) =>
    assert.deepEqual(await change(edit), { status: "updated" });
  const td = (row, column) =>
    table
      .locator(
        'td[data-row-id="' + row.id + '"][data-column-id="' + column.id + '"]',
      )
      .first();
  const cell = td(row, col);
  await expect(cell).toContainText("متن 🌱 sample");
  const old = await get();
  assert.equal(old.text, "متن 🌱 sample");
  await update({
    kind: "row",
    rowId: row.id,
    version: row.version,
    background: "blue",
  });
  await expect
    .poll(() => cell.evaluate((x) => x.style.backgroundColor))
    .toContain("headerBackground-blue");
  await update({
    kind: "column",
    columnId: col.id,
    version: col.version,
    background: "teal",
    width: 198,
  });
  await expect(cell).toHaveCSS("min-width", "198px");
  await expect(cell).toHaveCSS("max-width", "198px");
  await expect
    .poll(() => cell.evaluate((x) => x.style.backgroundColor))
    .toContain("headerBackground-teal");
  await expect
    .poll(() => td(row, otherCol).evaluate((x) => x.style.backgroundColor))
    .toContain("headerBackground-blue");
  const columnColor = await cell.evaluate(
    (x) => getComputedStyle(x).backgroundColor,
  );
  const rowColor = await td(row, otherCol).evaluate(
    (x) => getComputedStyle(x).backgroundColor,
  );
  assert.notEqual(columnColor, rowColor);
  assert.notEqual(columnColor, "rgba(0, 0, 0, 0)");
  assert.equal((await get()).background, "teal");
  const style = { bold: true, color: "purple", background: "yellow" };
  const mark = {
    ...address,
    kind: "format",
    version: old.version,
    offset: 0,
    length: 3,
    style,
  };
  await update(mark);
  assert.deepEqual(await change(mark), { code: "stale" });
  const span = cell
    .locator("affine-text > span")
    .filter({ hasText: "متن" })
    .first();
  await expect
    .poll(() => span.evaluate((x) => Number(getComputedStyle(x).fontWeight)))
    .toBeGreaterThan(500);
  await expect
    .poll(() => span.evaluate((x) => x.style.color))
    .toContain("foreground-purple");
  await expect
    .poll(() => span.evaluate((x) => x.style.backgroundColor))
    .toContain("highlight-yellow");
  const current = await get();
  assert.deepEqual(current.runs[0].style, style);
  await update({
    ...address,
    kind: "replace",
    version: current.version,
    offset: 7,
    length: 6,
    text: "مثال",
    style: { italic: true },
  });
  await expect(cell).toContainText("متن 🌱 مثال");
  const italic = cell
    .locator("affine-text > span")
    .filter({ hasText: "مثال" })
    .first();
  await expect(italic).toHaveCSS("font-style", "italic");
  const lastColumn = (await columns()).items[0];
  assert.equal(lastColumn.width, 198);
  await update({
    kind: "column",
    columnId: col.id,
    version: lastColumn.version,
    background: null,
  });
  await expect(cell).toHaveCSS("background-color", rowColor);
  await expect(cell).toHaveCSS("min-width", "198px");
  const target = td(second.items[0], col).locator("rich-text");
  await target.scrollIntoViewIfNeeded();
  if (mobile) {
    await touch(target);
    await expect(target).toContainText("Second row");
  } else {
    await target.click();
    await page.keyboard.press("Control+a");
    await page.keyboard.type("Edited here");
    await expect
      .poll(async () => (await get({ rowId: second.items[0].id })).text)
      .toBe("Edited here");
  }
  const after = await get();
  assert.equal(after.text, "متن 🌱 مثال");
  assert.deepEqual(after.runs[0].style, style);
  assert.equal(after.background, "blue");
  await open(other);
  await expect(
    page
      .locator("editor-host")
      .getByText("Outside the table", { exact: true })
      .first(),
  ).toBeVisible({ timeout: 18000 });
  await open(id);
  await expect(italic).toHaveCSS("font-style", "italic", { timeout: 19000 });
  await expect(cell).toHaveCSS("min-width", "198px");
  await expect(cell).toHaveCSS("background-color", rowColor);
  assert.deepEqual((await get()).runs, after.runs);
  assert.equal((await get({ columnId: otherCol.id })).text, "قیمت");
  console.log(
    "Native table text, formatting, widths, fills, stale protection and reopening passed",
    { mobile, fa },
  );
}
