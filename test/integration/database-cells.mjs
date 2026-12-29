import assert from "node:assert/strict";

export async function testDatabaseCells(page, expect, mobile, fa) {
  assert(await page.evaluate(() => capabilityFixture.databaseCellsSupported()));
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
  const location = await page.evaluate(() =>
    capabilityFixture.newCellDatabase(),
  );
  const { id, other, blockId, rowId } = location;
  if (cloud) await ready([id, other]);
  const open = async (id) => {
    await page.evaluate((id) => capabilityFixture.goToNote(id), id);
    await expect
      .poll(
        () => page.evaluate(() => capabilityFixture.workspace().activeDocId),
        { timeout: 16000 },
      )
      .toBe(id);
  };
  const read = () =>
    page.evaluate(
      (location) => capabilityFixture.readDatabaseCells(location),
      location,
    );
  const write = (...edits) =>
    page.evaluate(
      ([location, edits]) =>
        capabilityFixture
          .applyDatabaseCells(location, edits)
          .catch((error) => ({ code: error.code })),
      [location, edits],
    );
  const patch = ({ columnId, version }, edit) => ({
    rowId,
    columnId,
    version,
    ...edit,
  });
  await open(id);
  const db = page
    .locator('editor-host [data-block-id="' + blockId + '"]')
    .first();
  const title = db.locator('[data-testid="title"]').first();
  const details = db.locator('[data-testid="rich-text"]').first();
  const link = db.locator('a[data-testid="property-link-a"]').first();
  const visible = { timeout: 24000 };
  await expect(title).toContainText("Daily", visible);
  await expect(details).toContainText("متن 🌱 sample", visible);
  const state = await read();
  assert.equal(state.fields.rowId, rowId);
  assert.equal(state.fields.flavour, "affine:paragraph");
  assert.equal(state.type.value, state.fields.type);
  assert.equal(state.author.value, state.fields.createdBy);
  assert.equal(state.added.value, state.fields.createdAt);
  assert(state.added.readonly && state.author.readonly && state.type.readonly);
  assert.equal(state.details.value, "متن 🌱 sample");
  const style = { bold: true, color: "purple" };
  const mark = patch(state.details, {
    kind: "format",
    offset: 0,
    length: 3,
    style,
  });
  const site = "https://example.test/tasks";
  assert.equal(
    await write(
      mark,
      patch(state.title, {
        kind: "replace",
        offset: 0,
        length: 5,
        text: "Weekly",
        style: { italic: true },
      }),
      patch(state.site, { kind: "set", type: "link", value: site }),
      patch(state.points, { kind: "set", type: "number", value: 21 }),
    ),
    "updated",
  );
  await expect(title).toContainText("Weekly");
  await expect(link).toHaveAttribute("href", site);
  await expect(
    title.locator("affine-text > span").filter({ hasText: "Weekly" }).first(),
  ).toHaveCSS("font-style", "italic");
  const marked = details
    .locator("affine-text > span")
    .filter({ hasText: "متن" })
    .first();
  await expect
    .poll(() => marked.evaluate((x) => Number(getComputedStyle(x).fontWeight)))
    .toBeGreaterThan(500);
  await expect
    .poll(() => marked.evaluate((x) => x.style.color))
    .toContain("foreground-purple");
  assert.deepEqual(await write(mark), { code: "stale" });
  assert.deepEqual(
    await write(
      patch(
        { ...state.added, version: "forged" },
        {
          kind: "set",
          type: "date",
          value: 1,
        },
      ),
    ),
    { code: "read_only" },
  );
  const changed = await read();
  assert.equal(changed.points.value, 21);
  assert.equal(changed.site.value, site);
  assert.deepEqual(changed.details.runs[0].style, style);
  assert.equal(changed.fields.createdAt, state.fields.createdAt);
  assert.equal(
    await write(
      patch(changed.details, {
        kind: "replace",
        offset: 7,
        length: 6,
        text: "نمونه",
        style: { underline: true },
      }),
    ),
    "updated",
  );
  await expect(details).toContainText("متن 🌱 نمونه");
  await open(other);
  await expect(
    page
      .locator("editor-host")
      .getByText("Outside the database", { exact: true })
      .first(),
  ).toBeVisible(visible);
  await open(id);
  await expect(title).toContainText("Weekly", visible);
  await expect(details).toContainText("متن 🌱 نمونه", visible);
  await expect(link).toHaveAttribute("href", site);
  const reopened = await read();
  assert.deepEqual(reopened.details.runs[0].style, style);
  assert.equal(reopened.details.runs.at(-1).style.underline, true);
  assert.equal(reopened.points.value, 21);
  assert.equal(reopened.fields.createdAt, state.fields.createdAt);
  console.log(
    "Native database fields, formatted titles, links, stale writes and reopening passed",
    { mobile, fa },
  );
}
