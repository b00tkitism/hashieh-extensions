import assert from "node:assert/strict";

/** An external consumer supplies the choices. Playwright drives the native menus. */
export async function testEditorSuggestions(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  assert(await page.evaluate(() => capabilityFixture.suggestionsSupported()));
  if (process.argv.includes("--suggestions") && !mobile)
    await expect(page.locator("editor-host").first()).toBeVisible({
      timeout: 18000,
    });
  const { id, target, blocks, names } = await page.evaluate(() =>
    capabilityFixture.newSuggestionsPage(),
  );
  if (
    await page.evaluate(() => capabilityFixture.workspace().kind === "cloud")
  ) {
    await expect
      .poll(
        () =>
          page.evaluate(
            (ids) => capabilityFixture.containsNotes(ids),
            [id, target],
          ),
        { timeout: 30000 },
      )
      .toBe(true);
  }
  await page.evaluate((id) => capabilityFixture.goToNote(id), id);
  await expect
    .poll(
      () => page.evaluate(() => capabilityFixture.workspace().activeDocId),
      { timeout: 18000 },
    )
    .toBe(id);
  const paragraph = (index) =>
    page.locator('editor-host [data-block-id="' + blocks[index] + '"]').first();
  const status = () =>
    page.evaluate(() => capabilityFixture.suggestionsStatus());
  const rows = () =>
    page.evaluate((id) => capabilityFixture.suggestionsRead(id), id);
  const read = async (index) =>
    (await rows()).find((row) => row.id === blocks[index]);
  const focus = async (index) => {
    const row = paragraph(index);
    await expect(row).toContainText(names[index], { timeout: 18000 });
    const area = row.locator("rich-text").first();
    await area.scrollIntoViewIfNeeded();
    if (mobile) await touch(area);
    else await area.click();
    await page.evaluate(
      ({ id, block, offset }) =>
        capabilityFixture.suggestionCaret(id, block, offset),
      { id, block: blocks[index], offset: names[index].length },
    );
    await expect
      .poll(() => page.evaluate(() => capabilityFixture.selection()?.offset))
      .toBe(names[index].length);
  };
  const write = (text) => page.keyboard.type(text, { delay: 70 });
  const menu = page
    .locator(
      "affine-linked-doc-popover .linked-doc-popover, affine-mobile-linked-doc-menu",
    )
    .first();
  const choice = (name) => menu.getByRole("button", { name, exact: true });
  const choose = async (option) => {
    await option.scrollIntoViewIfNeeded();
    if (mobile) await touch(option);
    else await option.click();
  };
  const text = "نمونه <strong>";
  await focus(0);
  await write(" @slow");
  await expect(menu).toBeVisible();
  await expect
    .poll(async () => (await status()).asked, {
      timeout: 10000,
    })
    .toContain("inline:words:slow");
  await write("x");
  await expect(choice(text)).toBeVisible({ timeout: 12000 });
  await expect(menu).toContainText("عبارت‌ها");
  await expect(menu).not.toContainText("Late response");
  assert((await status()).cancelled > 0);
  assert.equal((await status()).regexCalls, 0);
  await expect(
    menu
      .locator("[data-id=import], [data-id='create:page'], [data-id=create]")
      .first(),
  ).toBeVisible();
  if (!mobile) {
    const row = choice(text);
    for (let i = 0; i < 30 && (await row.getAttribute("hover")) !== "true"; i++)
      await page.keyboard.press("ArrowDown");
    await expect(row).toHaveAttribute("hover", "true");
    // Simulate the native auto-focus pass after a late member or document.
    await page
      .locator("affine-linked-doc-popover")
      .evaluate((el) => el._updateAutoFocusedItem());
    await expect(row).toHaveAttribute("hover", "true");
    await page.keyboard.press("Enter");
  } else await choose(choice(text));
  await expect(menu).toBeHidden();
  await expect.poll(async () => (await read(0)).text).toBe("First " + text);
  if (!mobile) {
    await page.keyboard.press("Control+z");
    await expect.poll(async () => (await read(0)).text).toBe("First @slowx");
    await page.keyboard.press("Control+y");
    await expect.poll(async () => (await read(0)).text).toBe("First " + text);
  }
  await focus(1);
  await write(" [[hint");
  const title = "سند پیشنهادی · " + target;
  await expect(choice(title)).toBeVisible({ timeout: 14000 });
  await expect(menu).toContainText("پیشنهاد پیوند");
  await expect(menu).not.toContainText("not-readable");
  await choose(choice(title));
  await expect(menu).toBeHidden();
  await expect(paragraph(1).locator("affine-reference")).toContainText(
    "سند پیشنهادی",
  );
  assert.equal(
    (await read(1)).textRuns.at(-1).attributes.reference.pageId,
    target,
  );

  await focus(2);
  await write(" @web");
  const url = "https://example.test/guide";
  await expect(choice(url)).toBeVisible({ timeout: 14000 });
  await choose(choice(url));
  await expect(menu).toBeHidden();
  await expect.poll(async () => (await read(2)).text).toBe("Website " + url);
  assert.equal((await read(2)).textRuns.at(-1).attributes.link, url);
  if (!mobile) {
    await focus(4);
    await page.keyboard.press("Enter");
    await write("/link");
    await expect(page.locator(".slash-menu").first()).toBeVisible();
    await page.keyboard.press("Enter");
    const picker = page.getByTestId("cmdk-quick-search");
    await expect(picker).toBeVisible({ timeout: 14000 });
    await picker.locator("[cmdk-input]").fill("hint");
    await expect(picker).toContainText("پیشنهاد پیوند", { timeout: 14000 });
    const card = picker.locator("[cmdk-item]").filter({ hasText: title });
    await expect(card).toBeVisible();
    await card.click();
    await expect(picker).toBeHidden();
    await expect
      .poll(async () =>
        (await rows()).some(
          (row) =>
            row.flavour === "affine:embed-linked-doc" &&
            row.props.pageId === target,
        ),
      )
      .toBe(true);
    const snapshot = await rows();
    const cardId = snapshot.find(
      (row) => row.flavour === "affine:embed-linked-doc",
    ).id;
    const children = snapshot.find(
      (row) =>
        row.flavour === "affine:note" && row.children.includes(blocks[4]),
    ).children;
    assert.equal((await status()).redirected, true);
    assert(
      children.indexOf(cardId) > children.indexOf(blocks[4]),
      "provider cleanup redirected the insertion",
    );
    assert((await status()).asked.includes("insert-link:links:hint"));
    assert(!(await status()).asked.includes("insert-link:words:hint"));
    console.log(
      "Insert Link created a native note card at the selected block before provider cleanup moved the caret",
    );
  }
  await focus(3);
  await write(" @stop");
  await expect(choice(text)).toBeVisible({ timeout: 14000 });
  if (!mobile) {
    await choice(text).hover();
    await expect(choice(text)).toHaveAttribute("hover", "true");
  }
  await page.evaluate(() => capabilityFixture.stopSuggestions());
  await expect(choice(text)).toHaveCount(0);
  await expect(menu).toBeVisible();
  if (mobile) await touch(paragraph(0).locator("rich-text").first());
  else {
    await page
      .locator("affine-linked-doc-popover")
      .evaluate((el) => el._updateAutoFocusedItem());
    await page.keyboard.press("Enter");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
  }
  await expect(menu).toBeHidden();
  assert.equal((await read(3)).text, "Stop @stop");
  assert.equal((await status()).regexCalls, 0);
  console.log(
    "Native suggestions: keyboard or touch, cancelled provider, grouped RTL text, document links, HTTPS, disposal and retained native commands passed",
  );
}
