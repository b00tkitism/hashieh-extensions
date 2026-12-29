import assert from "node:assert/strict";

export async function testDatabaseChanges(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  assert(
    await page.evaluate(() => capabilityFixture.databaseChangesSupported()),
  );
  const cloud = await page.evaluate(
    () => capabilityFixture.workspace().kind === "cloud",
  );
  const ready = async (ids) => {
    if (cloud)
      await expect
        .poll(
          () =>
            page.evaluate((ids) => capabilityFixture.containsNotes(ids), ids),
          { timeout: 30000 },
        )
        .toBe(true);
  };
  await ready([]);
  const target = await page.evaluate(() =>
    capabilityFixture.newChangesDatabase(),
  );
  const { id, block, row, tab } = target;
  await ready([id]);
  await page.evaluate((id) => capabilityFixture.goToNote(id), id);
  const database = page
    .locator('editor-host [data-block-id="' + block + '"]')
    .first();
  const checkbox = database.locator(".affine-database-checkbox").first();
  await expect(checkbox).toBeVisible({ timeout: 24000 });
  const stop = () =>
    page.evaluate(() => capabilityFixture.stopDatabaseChanges());
  const take = () =>
    page.evaluate(() => capabilityFixture.takeDatabaseChanges());
  const set = (action) =>
    page.evaluate(
      ([target, action]) =>
        capabilityFixture.mutateChangesDatabase(target, action),
      [target, action],
    );
  await page.evaluate(
    (data) => capabilityFixture.watchDatabaseChanges(data),
    target,
  );
  try {
    await set("elsewhere");
    assert(!(await take()).some((event) => event.self));
    const title = database.locator("affine-database-title textarea").first();
    const readOnly = mobile && (await title.isDisabled());
    await checkbox.scrollIntoViewIfNeeded();
    if (mobile) await touch(checkbox);
    else await checkbox.click();
    if (readOnly) {
      // A read-only native mobile view still follows edits made by a
      // permitted writer. Preserve the user's mobile editing preference.
      await expect(title).toBeDisabled();
      await expect(checkbox).not.toHaveClass(/\bchecked\b/);
      const label = database.locator('[data-testid="title"]').first();
      assert(
        await label.evaluate((node) => node.readonly && !node.isEditing$.value),
      );
      assert(
        !(await take()).some((event) =>
          event.cells.some((cell) => cell.columnId === "done"),
        ),
      );
      await set("check");
    }
    await expect(checkbox).toHaveClass(/\bchecked\b/, { timeout: 10000 });
    const native = await take();
    assert(
      native.some(
        (event) =>
          event.self === readOnly &&
          event.cells.some(
            (cell) => cell.rowId === row && cell.columnId === "done",
          ),
      ),
      JSON.stringify(native),
    );
    await set("batch");
    const writes = (await take()).filter((event) => event.self);
    assert.equal(writes.length, 1, JSON.stringify(writes));
    const [event] = writes;
    assert.equal(event.docId, id);
    assert.equal(event.databaseId, block);
    assert.equal(event.source, "plugin");
    assert(event.origin && event.title && !event.schema && !event.reload);
    assert.deepEqual(event.rows.changed, [row]);
    assert.deepEqual(event.cells.map((cell) => cell.columnId).sort(), [
      "score",
      "title",
    ]);
    assert.doesNotMatch(JSON.stringify(event), /کارها|الف/);
    await expect(
      database.locator('[data-testid="title"]').first(),
    ).toContainText("الف");
    await set("schema");
    const schema = (await take()).find((event) => event.self && event.schema);
    assert(schema && schema.columns.added.includes("priority"));
    assert(schema.rows.order && schema.rows.added.length === 1);
    await set("view");
    const view = (await take()).find(
      (event) => event.self && event.views.changed.includes(tab),
    );
    assert(view && !view.rows.order);
    assert.deepEqual(
      view.viewSettings.find((item) => item.viewId === tab).settings.sort(),
      ["name", "sort"],
    );
    await stop();
    await take();
    await set("more");
    assert.deepEqual(await take(), []);
  } finally {
    await stop();
  }
  console.log(
    "Verified native database change events, granular writes and disposal",
    { mobile, cloud, fa },
  );
}
