import assert from "node:assert/strict";

/** Only Playwright inspects the native renderer. The consumer uses public APIs. */
export async function testBlockExtras(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  assert(await page.evaluate(() => capabilityFixture.extrasSupported()));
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
  const data = await page.evaluate(() => capabilityFixture.newExtrasPage());
  const { id, other, original, paragraph, list, source } = data;
  if (cloud) await ready([id, other]);
  const open = async (key) => {
    await page.evaluate((key) => capabilityFixture.goToNote(key), key);
    await expect
      .poll(
        () => page.evaluate(() => capabilityFixture.workspace().activeDocId),
        { timeout: 18000 },
      )
      .toBe(key);
  };
  const block = (id) =>
    page.locator('editor-host [data-block-id="' + id + '"]').first();
  const body = block(paragraph);
  const item = block(list);
  const range = body.locator("rich-text").first();
  const selection = () => page.evaluate(() => capabilityFixture.selection());
  const calls = () => page.evaluate(() => capabilityFixture.extrasReceived());
  const read = () =>
    page.evaluate((id) => capabilityFixture.extrasRead(id), id);
  const text = async () =>
    (await read()).find((row) => row.id === paragraph)?.text;
  const inspect = (row) =>
    row.getByRole("button", { name: "بازبینی", exact: true });
  const update = (row) =>
    row.getByRole("button", { name: "Add check", exact: true });
  const click = async (node) => {
    await node.evaluate((node) => node.scrollIntoView({ block: "center" }));
    if (mobile) await touch(node);
    else await node.click();
  };
  await open(id);
  await expect(range).toContainText(original, { timeout: 24000 });
  await expect(item.locator("rich-text").first()).toContainText("چای");
  await click(range);
  if (process.argv.includes("--android")) {
    // Let the touch finish placing the native caret before setting a range.
    await expect.poll(async () => {
      if (await range.evaluate(node => node.contains(document.activeElement)
          && node.contains(getSelection()?.anchorNode))) return true;
      await click(range);
      return false;
    }, {timeout: 15000,intervals:[300,450,700]}).toBe(true);
    await expect.poll(async () => (await selection())?.id).toBe(paragraph);
  }
  await page.evaluate(
    ({ id, paragraph }) => capabilityFixture.extrasSelection(id, paragraph),
    data,
  );
  await expect.poll(async () => (await selection())?.selected).toBe("irs");
  const renderer = await range.elementHandle();
  const before = await read();
  await page.evaluate(
    ({ id, paragraph, list }) =>
      capabilityFixture.showExtras(id, paragraph, list),
    data,
  );
  await expect(inspect(body)).toBeVisible({ timeout: 20000 });
  await expect(inspect(item)).toBeVisible();
  await expect(update(body)).toBeVisible();
  await expect(update(item)).toHaveCount(0);
  await expect(
    body.getByRole("group", { name: source, exact: true }),
  ).toHaveCount(2);
  await expect(body.getByText("نمونه <strong>", { exact: true })).toBeVisible();
  await expect(
    body.getByText("Before this paragraph", { exact: true }),
  ).toBeVisible();
  await expect(body.getByText("پس از بند", { exact: true })).toBeVisible();
  await expect(body.locator("[data-native-block-extra] strong")).toHaveCount(0);
  assert(await range.evaluate((node, before) => node === before, renderer));
  assert.deepEqual(await read(), before);
  assert.equal((await selection())?.selected, "irs");
  const layout = await body.evaluate((node) => {
    const before = node.querySelector(
      ":scope > [data-native-block-extra=before]",
    );
    const after = node.querySelector(
      ":scope > [data-native-block-extra=after]",
    );
    const native = node.querySelector(":scope > .affine-block-component");
    const rect = native.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(node);
    return {
      before: before.getBoundingClientRect().bottom <= rect.top + 1,
      after: after.getBoundingClientRect().top >= rect.bottom - 1,
      noneditable: !before.isContentEditable && !after.isContentEditable,
      fits: [before, after].every(
        (div) => div.scrollWidth <= div.clientWidth + 1,
      ),
      selected: range.toString(),
    };
  });
  assert(
    layout.before && layout.after && layout.noneditable && layout.fits,
    JSON.stringify(layout),
  );
  assert(layout.selected.includes(original));
  assert(!layout.selected.includes("نمونه"));
  assert(!layout.selected.includes("Add check"));
  if (mobile) {
    const box = await inspect(item).boundingBox();
    assert(box && box.width >= 44 && box.height >= 44, JSON.stringify(box));
  }
  await click(inspect(item));
  await expect
    .poll(async () => (await calls()).length, { timeout: 12000 })
    .toBe(1);
  const [target] = await calls();
  assert.equal(target.doc, id);
  assert.equal(target.id, list);
  assert.equal(target.kind, "block");
  assert.equal(target.offset, -1);
  assert.equal(target.selected, "");
  await expect(inspect(item)).toHaveAttribute("aria-pressed", "true");
  if (!mobile) {
    assert.equal((await selection())?.selected, "irs");
    await inspect(body).focus();
    await expect(inspect(body)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(inspect(body)).toHaveAttribute("aria-pressed", "true", {
      timeout: 12000,
    });
    assert.equal((await calls())[1].id, paragraph);
    await page.keyboard.press("Tab");
    await expect(update(body)).toBeFocused();
    await page.keyboard.press("Space");
  } else await click(update(body));
  await expect.poll(text, { timeout: 12000 }).toBe("✓ " + original);
  await expect(range).toContainText("✓ " + original);
  // The text is visible as soon as the transaction commits. The consumer
  // records the call after docs.edit has also confirmed the device save.
  await expect
    .poll(async () => (await calls()).map((at) => at.id), { timeout: 30000 })
    .toEqual(mobile ? [list, paragraph] : [list, paragraph, paragraph]);
  if (!mobile) {
    await click(range);
    await page.keyboard.press("Control+z");
    await expect.poll(text).toBe(original);
    await page.keyboard.press("Control+y");
    await expect.poll(text).toBe("✓ " + original);
  }
  await open(other);
  await expect(
    page.locator("editor-host").getByText("Outside", { exact: true }).first(),
  ).toBeVisible({ timeout: 20000 });
  await expect(page.locator("[data-native-block-extra]")).toHaveCount(0);
  await open(id);
  await expect(inspect(body)).toBeVisible({ timeout: 22000 });
  await expect(inspect(body)).toHaveCount(1);
  await page.evaluate(() => capabilityFixture.hideExtrasAction());
  await expect(inspect(body)).toHaveCount(0);
  await expect(inspect(item)).toHaveCount(0);
  const button = await update(body).elementHandle();
  const saved = await read();
  const received = await calls();
  await page.evaluate(() => capabilityFixture.stopExtras());
  await expect(page.locator("[data-native-block-extra]")).toHaveCount(0);
  await button.evaluate((node) => node.click());
  assert.deepEqual(await calls(), received);
  assert.deepEqual(await read(), saved);
  await expect(range).toContainText("✓ " + original);
  await button.dispose();
  await renderer.dispose();
  console.log(
    "Native block renderer, bounded text, command targets, selection, editing and cleanup passed",
    { mobile, fa },
  );
}
