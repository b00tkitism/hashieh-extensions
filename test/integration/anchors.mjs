import assert from "node:assert/strict";

export async function testAnchors(page, expect, mobile, fa) {
  assert(await page.evaluate(() => capabilityFixture.anchorsSupported()));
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
  const place = await page.evaluate(() => capabilityFixture.newAnchorPage());
  const { id, blockId, elementId } = place;
  await ready([id]);
  const keys = await page.evaluate(
    (place) => capabilityFixture.setPageAnchors(place),
    place,
  );
  const read = (id) =>
    page.evaluate(
      ([id, keys]) => capabilityFixture.readPageAnchors(id, keys),
      [id, keys],
    );
  const attached = await read(id);
  const text = "Launch 🌱 امروز";
  const marked = "امروز";
  assert.deepEqual(attached.text, {
    status: "attached",
    blockId,
    target: {
      kind: "text",
      blockId,
      offset: text.indexOf(marked),
      length: marked.length,
    },
  });
  assert.equal(attached.block.status, "attached");
  assert.deepEqual(attached.region.target, {
    kind: "region",
    elementId,
    bounds: { x: 540, y: 320, w: 80, h: 40 },
  });
  await page.evaluate((id) => capabilityFixture.goToNote(id), id);
  const paragraph = page
    .locator('editor-host [data-block-id="' + blockId + '"]')
    .first();
  const visible = { timeout: 24000 };
  await expect(paragraph).toContainText(text, visible);
  const duplicate = await page.evaluate(
    (place) => capabilityFixture.editPageAnchors(place),
    place,
  );
  await expect(paragraph).toContainText("قبل " + text, visible);
  await ready([id, duplicate]);
  const moved = await read(id);
  const copy = await read(duplicate);
  for (const entry of [moved, copy]) {
    assert.equal(entry.text.status, "moved");
    assert.equal(entry.block.status, "moved");
    assert.equal(entry.block.target.blockId, entry.text.target.blockId);
    assert.equal(entry.text.target.offset, ("قبل " + text).indexOf(marked));
    assert.equal(entry.text.target.length, marked.length);
    assert.equal(entry.region.status, "moved");
    assert.deepEqual(entry.region.target.bounds, {
      x: 380,
      y: 140,
      w: 160,
      h: 80,
    });
  }
  assert.equal(moved.text.blockId, blockId);
  assert.notEqual(copy.text.blockId, blockId);
  assert(
    await page.evaluate(
      ([place, keys]) => capabilityFixture.erasePageAnchors(place, keys),
      [place, keys],
    ),
  );
  const deleted = { status: "deleted" };
  assert.deepEqual(await read(id), {
    text: deleted,
    block: deleted,
    region: deleted,
  });
  assert.deepEqual(await read(duplicate), copy);
  if (!mobile) {
    await page.evaluate((id) => capabilityFixture.goToNote(id), duplicate);
    const original = copy.text.blockId;
    const line = page
      .locator('editor-host [data-block-id="' + original + '"] rich-text')
      .first();
    await expect(line).toContainText("قبل " + text, visible);
    await line.click();
    await page.evaluate(
      ([doc, block, offset]) =>
        capabilityFixture.focusAnchorText(doc, block, offset),
      [duplicate, original, copy.text.target.offset],
    );
    await expect
      .poll(() =>
        page.evaluate(() => {
          const pos = capabilityFixture.selection();
          return [pos?.id, pos?.offset, pos?.length];
        }),
      )
      .toEqual([original, copy.text.target.offset, 0]);
    await page.keyboard.press("Enter");
    const location = () =>
      page.evaluate(
        ([doc, key]) => capabilityFixture.readAnchorText(doc, key),
        [duplicate, keys.text],
      );
    await expect
      .poll(async () => (await location()).target?.offset, visible)
      .toBe(0);
    const after = await location();
    assert.equal(after.status, "moved");
    assert.notEqual(after.blockId, original);
    await expect(
      page
        .locator(
          'editor-host [data-block-id="' + after.blockId + '"] rich-text',
        )
        .first(),
    ).toContainText(marked, visible);
    await page.keyboard.press("Control+z");
    await expect.poll(location, visible).toEqual(copy.text);
  }
  console.log(
    "persistent anchors",
    mobile ? "mobile" : "desktop",
    fa ? "fa" : "en",
    cloud ? "cloud" : "local",
  );
}
