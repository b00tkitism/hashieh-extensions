import assert from "node:assert/strict";

export async function testDatabaseInteraction(
  page,
  expect,
  mobile,
  fa,
  touch = (node) => node.tap(),
) {
  assert(
    await page.evaluate(() => capabilityFixture.databaseInteractionSupported()),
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
  const location = await page.evaluate(() =>
    capabilityFixture.newInteractionDatabase(),
  );
  const { id, blockId, viewId, ids } = location;
  if (cloud) await ready([id]);
  await page.evaluate((id) => capabilityFixture.goToNote(id), id);
  const database = page
    .locator('editor-host [data-block-id="' + blockId + '"]')
    .first();
  const nativeRows = database.locator("data-view-table-row,mobile-table-row");
  const nativeIds = () =>
    nativeRows.evaluateAll((rows) => rows.map((row) => row.dataset.rowId));
  const read = (options) =>
    page.evaluate(
      ([location, options]) =>
        capabilityFixture.readInteractionDatabase(location, options),
      [location, options],
    );
  const position = (snapshot, rowId) => {
    const row = snapshot.rows.find((row) => row.rowId === rowId);
    assert.ok(row);
    return {
      blockId,
      viewId,
      version: snapshot.version,
      rowId,
      index: row.index,
    };
  };
  const reveal = (target, focus = false) =>
    page.evaluate(
      ([id, target]) =>
        capabilityFixture
          .revealInteractionCell(id, target)
          .catch((error) => ({ code: error.code })),
      [id, { ...target, columnId: "points", focus }],
    );
  const open = (target) =>
    page.evaluate(
      ([id, target]) =>
        capabilityFixture
          .openInteractionRow(id, target)
          .catch((error) => ({ code: error.code })),
      [id, target],
    );
  await expect(nativeRows).toHaveCount(3, { timeout: 24000 });
  await expect(database).toContainText("ردیف آخر");
  assert.deepEqual(await nativeIds(), ids);
  await expect
    .poll(
      async () => {
        try {
          return (await read()).viewId;
        } catch (error) {
          return error.message;
        }
      },
      { timeout: 20000 },
    )
    .toBe(viewId);
  const first = await read({ limit: 1 });
  assert.equal(first.type, "table");
  assert.equal(first.count, 3);
  assert.deepEqual(first.groups, []);
  assert.ok(first.cursor);
  const next = await read({ cursor: first.cursor });
  assert.equal(next.version, first.version);
  assert.deepEqual(
    [...first.rows, ...next.rows].map((row) => row.rowId),
    ids,
  );
  assert.ok(next.columnIds.includes("points"));
  const old = position(next, ids[2]);
  assert.deepEqual(await reveal(old), { status: "revealed", focused: false });
  await expect(nativeRows.nth(2)).toBeInViewport();

  await page.evaluate(
    (location) => capabilityFixture.groupInteractionRows(location),
    location,
  );
  await expect
    .poll(
      async () => {
        try {
          return (await read()).groups.filter(
            (group) => group.collapsed === false,
          ).length;
        } catch {
          return 0;
        }
      },
      { timeout: 16000 },
    )
    .toBeGreaterThanOrEqual(3);
  const grouped = await read();
  const groupIndex = grouped.rows.find(
    (row) => row.rowId === ids[0],
  ).groupIndex;
  assert.equal(typeof grouped.groups[groupIndex].key, "string");
  assert.equal(
    grouped.rows.filter((row) => row.groupIndex === groupIndex).length,
    2,
  );
  assert.deepEqual(
    grouped.rows.map((row) => row.rowId),
    await nativeIds(),
  );
  assert.deepEqual(await reveal(old), { code: "stale" });
  const collapse = (snapshot, collapsed) =>
    page.evaluate(
      ([id, target]) =>
        capabilityFixture
          .collapseInteractionGroup(id, target)
          .catch((error) => ({ code: error.code })),
      [
        id,
        { blockId, viewId, version: snapshot.version, groupIndex, collapsed },
      ],
    );
  assert.deepEqual(await collapse(grouped, true), { collapsed: true });
  await expect(nativeRows).toHaveCount(1);
  const folded = await read();
  assert.equal(folded.groups[groupIndex].collapsed, true);
  assert.deepEqual(
    folded.rows.map((row) => row.rowId),
    [ids[1]],
  );
  assert.deepEqual(await collapse(grouped, false), { code: "stale" });
  const toggle = database
    .locator('.group-toggle-btn[aria-expanded="false"]')
    .first();
  await expect(toggle).toBeVisible();
  if (mobile) await touch(toggle);
  else await toggle.press("Enter");
  await expect(nativeRows).toHaveCount(3);
  await expect(
    database.locator('.group-toggle-btn[aria-expanded="true"]').first(),
  ).toBeVisible();
  const expanded = await read();
  assert.equal(expanded.groups[groupIndex].collapsed, false);
  assert.deepEqual(
    expanded.rows.map((row) => row.rowId),
    await nativeIds(),
  );

  const target = position(expanded, ids[1]);
  if (expanded.readOnly) {
    assert.ok(mobile);
    assert.deepEqual(await reveal(target, true), { code: "unavailable" });
    assert.deepEqual(await open(target), { code: "unavailable" });
    assert.deepEqual(await reveal(target), {
      status: "revealed",
      focused: false,
    });
    await expect(page.locator("affine-data-view-record-detail")).toHaveCount(0);
  } else {
    assert.deepEqual(await reveal(target, true), {
      status: "revealed",
      focused: true,
    });
    const selected = await read();
    assert.equal(selected.selection, "area");
    assert.equal(selected.focus.rowId, ids[1]);
    assert.equal(selected.focus.columnId, "points");
    assert.equal(selected.focus.editing, false);
    assert.deepEqual(
      selected.rows.filter((row) => row.selected).map((row) => row.rowId),
      [ids[1]],
    );
    assert.deepEqual(await open(position(selected, ids[1])), {
      status: "opened",
    });
    const panel = page.locator("affine-data-view-record-detail").first();
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Second item");
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  }
  console.log(
    "Native table order, paged selection, grouped collapse, cell reveal and row panels passed",
    { mobile, fa, readOnly: expanded.readOnly },
  );
}
