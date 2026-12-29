import assert from "node:assert/strict";

export async function testAllDocs(
  page,
  expect,
  mobile,
  fa,
  touch = (node) => node.tap(),
) {
  assert(await page.evaluate(() => capabilityFixture.allDocsSupported()));
  const workspace = await page.evaluate(() => capabilityFixture.workspace());
  const cloud = workspace.kind === "cloud";
  const ready = (ids) =>
    expect
      .poll(
        () => page.evaluate((ids) => capabilityFixture.containsNotes(ids), ids),
        { timeout: 30000 },
      )
      .toBe(true);
  if (cloud) await ready([]);
  const notes = await page.evaluate(() => capabilityFixture.newAllDocsNotes());
  const { a, b, c } = notes;
  if (cloud) await ready([a, b, c]);
  const timeout = 20000;
  const press = (node) => (mobile ? touch(node) : node.click());
  const choice = (name) =>
    page.locator('[data-all-docs-choice="' + name + '"]:visible').first();
  const deck = page
    .locator("[data-masonry-root]:visible")
    .filter({ has: page.getByTestId("doc-list-item") })
    .first();
  const row = (docId) =>
    deck
      .locator('[data-testid="doc-list-item"][data-doc-id="' + docId + '"]')
      .first();
  const nativeOrder = () =>
    deck
      .getByTestId("doc-list-item")
      .evaluateAll((items) => items.map((item) => item.dataset.docId));
  const order = (ids) => expect.poll(nativeOrder, { timeout }).toEqual(ids);
  const cell = (id) => row(id).locator("[data-all-docs-cell]");
  const badge = (id) => row(id).locator("[data-all-docs-badge]");
  const select = async (name, key) => {
    const node = choice(name);
    await expect(node).toBeVisible({ timeout });
    const value = key
      ? await node
          .locator('option[value$="/' + key + '"]')
          .getAttribute("value")
      : "";
    await node.selectOption({ value });
    await expect(node).toHaveValue(value);
  };
  try {
    await page.evaluate(
      ([notes, fa]) => capabilityFixture.mountAllDocs(notes, fa),
      [notes, fa],
    );
    await page.evaluate(() =>
      capabilityFixture.workbenchRoute({ kind: "all" }),
    );
    await select("filter", "mine");
    await select("sort", "points/asc");
    await order([b, a]);
    await expect(cell(a)).toHaveText("10");
    await expect(cell(b)).toHaveText("2");
    await expect(badge(a)).toHaveText(fa ? "بازبینی" : "Review");
    await expect(badge(a)).toHaveAttribute("data-tone", "warning");
    await expect(badge(b)).toHaveCount(0);
    await select("sort", "points/desc");
    await order([a, b]);
    await select("field", "owner");
    await expect(cell(a)).toHaveText("Amber");
    await expect(cell(b)).toHaveText("Blue");

    if (!mobile) {
      await row(a)
        .getByTestId("doc-list-item-title")
        .click({ modifiers: ["Shift"] });
      await expect(row(a)).toHaveAttribute("data-selected", "true");
    }
    const menu = row(b).getByTestId("doc-list-operation-button");
    if (!mobile) await row(b).locator("li").first().hover();
    await press(menu);
    const action = page
      .locator('[data-all-docs-action$="/inspect"]:visible')
      .first();
    await expect(action).toContainText(fa ? "دیدن ردیف" : "Inspect row");
    if (mobile) await touch(action);
    else await action.press("Enter");
    await expect
      .poll(() => page.evaluate(() => capabilityFixture.allDocsCalls()), {
        timeout,
      })
      .toEqual([
        {
          action: "inspect",
          target: {
            workspaceId: workspace.id,
            docId: b,
            selectedDocIds: mobile ? [] : [a],
          },
        },
      ]);
    await select("filter", "rest");
    await order([c]);
    await expect(cell(c)).toHaveText("Green");
    await select("filter", "mine");
    await order([a, b]);
    await expect(row(a)).toHaveAttribute("data-selected", "false");
    await page.evaluate(
      (notes) => capabilityFixture.updateAllDocs(notes),
      notes,
    );
    await order([a, c]);
    await expect(cell(a)).toHaveText("Changed");
    await expect(cell(c)).toHaveText("New");
    await expect(badge(c)).toBeVisible();
    await select("filter", "");
    await select("sort", "");
    await select("field", "");
    await expect(cell(c)).toHaveCount(0);
  } finally {
    await page.evaluate(() => capabilityFixture.closeAllDocs());
  }
  await expect(page.locator("[data-all-docs-choice]")).toHaveCount(0);
  await expect(page.locator("[data-all-docs-badge]")).toHaveCount(0);
}
