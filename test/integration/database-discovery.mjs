import assert from "node:assert/strict";

export async function testDatabaseDiscovery(page, expect, mobile, fa) {
  assert(
    await page.evaluate(() => capabilityFixture.databaseDiscoverySupported()),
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
    capabilityFixture.newDiscoveryDatabase(),
  );
  const { docId, blockId, ids, rows } = location;
  if (cloud) await ready([docId]);
  const active = () =>
    page.evaluate(() => capabilityFixture.workspace().activeDocId);
  const original = await active();
  const find = (cursor, limit) =>
    page.evaluate(
      ([docId, cursor, limit]) =>
        capabilityFixture.findDatabases(docId, cursor, limit),
      [docId, cursor, limit],
    );
  const schema = () =>
    page.evaluate(
      (location) => capabilityFixture.readDiscoverySchema(location),
      location,
    );
  await expect
    .poll(
      async () => {
        try {
          return (await find(undefined, 2)).items
            .map((item) => item.blockId)
            .sort();
        } catch (error) {
          return error.message;
        }
      },
      { timeout: 40000 },
    )
    .toEqual([...ids].sort());
  const first = await find();
  assert.equal(first.items.length, 1);
  assert.ok(first.cursor);
  const second = await find(first.cursor);
  assert.equal(second.cursor, undefined);
  const databases = [...first.items, ...second.items];
  assert.deepEqual(
    databases.map((item) => item.blockId).sort(),
    [...ids].sort(),
  );
  assert.ok(
    databases.every(
      (item) =>
        item.docId === docId && item.docTitle === "Indexed databases · کارها",
    ),
  );
  const db = await schema();
  assert.equal(db.title, "Work queue");
  assert.deepEqual(
    db.views.map((view) => view.type),
    ["table", "kanban"],
  );
  const field = (id) => db.columns.find((column) => column.id === id);
  assert.equal(field("details").projection, "text");
  assert.equal(field("points").projection, "value");
  const option = field("status").options.find(
    (item) => item.name === "Open",
  ).id;
  const query = (cursor) =>
    page.evaluate(
      ([location, option, cursor]) =>
        capabilityFixture
          .matchDiscoveryRows(location, option, cursor)
          .catch((error) => ({ code: error.code })),
      [location, option, cursor],
    );
  const before = await query();
  assert.deepEqual(before.items, [
    {
      rowId: rows[0],
      values: {
        title: "Plan",
        details: "امروز 🌱",
        points: 13,
        status: option,
      },
    },
  ]);
  assert.ok(before.cursor);
  const next = await query(before.cursor);
  assert.deepEqual(next.items, [
    {
      rowId: rows[2],
      values: {
        title: "بازبینی",
        details: "امروز",
        points: 34,
        status: option,
      },
    },
  ]);
  assert.equal(next.cursor, undefined);
  assert.equal(await active(), original);
  await page.evaluate(
    (location) =>
      capabilityFixture.updateDiscoveryDatabase({
        ...location,
        rowId: location.rows[0],
      }),
    location,
  );
  if (cloud) await ready([docId]);
  assert.deepEqual(await query(before.cursor), { code: "stale" });
  assert.deepEqual((await query()).items, next.items);
  assert.equal((await schema()).title, "Updated queue · امروز");
  await expect
    .poll(
      async () => {
        try {
          return (await find(undefined, 2)).items.find(
            (item) => item.blockId === blockId,
          )?.title;
        } catch (error) {
          return error.message;
        }
      },
      { timeout: 30000 },
    )
    .toBe("Updated queue · امروز");
  assert.equal(await active(), original);
  console.log(
    "Indexed database discovery, schema, live row filters and cursor invalidation passed",
    { mobile, fa },
  );
}
