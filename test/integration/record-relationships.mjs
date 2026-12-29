import assert from "node:assert/strict";

export async function testRecordRelationships(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const { enabled, ws, notes, drafts } = await page.evaluate(() =>
    capabilityFixture.seedRelationships(),
  );
  assert(enabled);
  await expect
    .poll(
      () => page.evaluate((ids) => capabilityFixture.containsNotes(ids), notes),
      { timeout: 45000 },
    )
    .toBe(true);
  const title = fa ? "بررسی پیوندهای رکوردها" : "Review record relationships";
  const list = (index, side) =>
    page.evaluate(
      ({ index, side }) => capabilityFixture.listRelationships(index, side),
      { index, side },
    );
  const result = () => page.evaluate(() => window.recordEdgeResult);
  async function review(index, remove, accept = true) {
    await page.evaluate(
      ({ index, remove }) => {
        window.recordEdgeDone = false;
        window.recordEdgeResult = capabilityFixture
          .changeRelationship(index, remove)
          .catch((error) => ({
            code: error.code ?? error.name,
            message: error.message,
          }))
          .finally(() => {
            window.recordEdgeDone = true;
          });
      },
      { index, remove },
    );
    await page.waitForFunction(
      () =>
        window.recordEdgeDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 45000 },
    );
    if (await page.evaluate(() => window.recordEdgeDone))
      assert.fail(
        drafts[index].key +
          " completed before review " +
          JSON.stringify(await result()),
      );
    const dialog = page.getByRole("alertdialog", { name: title, exact: true });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    await expect(dialog).toContainText(drafts[index].key);
    await expect(dialog).toContainText("outlineTree");
    for (const endpoint of [drafts[index].from, drafts[index].to]) {
      await expect(dialog).toContainText(endpoint.docId ?? endpoint.id);
      if (endpoint.blockId)
        await expect(dialog).toContainText(endpoint.blockId);
    }
    const label = remove
      ? fa
        ? "حذف پیوند"
        : "Remove link"
      : fa
        ? "افزودن پیوند"
        : "Add link";
    const button = accept
      ? dialog.getByRole("button", { name: label, exact: true })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0, { timeout: 25000 });
    const response = await result();
    assert(!response?.code, JSON.stringify(response));
    return response;
  }
  assert.equal(await review(0, false, false), "cancelled");
  for (const [index, draft] of drafts.entries()) {
    assert.deepEqual(await list(index, "from"), []);
    const edge = await review(index, false);
    assert(edge.id && edge.extensionId);
    assert.deepEqual(edge, {
      ...draft,
      id: edge.id,
      extensionId: edge.extensionId,
      missing: [],
      workspaceId: ws,
    });
    assert.deepEqual(await list(index, "from"), [edge]);
    assert.deepEqual(await list(index, "to"), [edge]);
    if (index === 1) {
      assert.equal(await review(index, true, false), "cancelled");
      assert.deepEqual(await list(index, "to"), [edge]);
    }
    assert.equal(await review(index, true), "removed");
    assert.deepEqual(await list(index, "from"), []);
    assert.deepEqual(await list(index, "to"), []);
  }
  await review(1, false);
  await page.evaluate(() => capabilityFixture.trashRelationshipSource());
  const cleanup = () =>
    page.evaluate(() => capabilityFixture.removeMissingRelationships());
  assert.equal(await cleanup(), 0);
  async function approveDeletionOfSyntheticSource(prune) {
    await page.evaluate(
      ({ prune, id }) => {
        window.recordEdgeDone = false;
        window.recordEdgeResult = (
          prune
            ? capabilityFixture.removeMissingRelationships()
            : capabilityFixture.request(id)
        )
          .catch((error) => ({ code: error.code, message: error.message }))
          .finally(() => {
            window.recordEdgeDone = true;
          });
      },
      { prune, id: notes[0] },
    );
    await page.waitForFunction(
      () =>
        window.recordEdgeDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 45000 },
    );
    if (await page.evaluate(() => window.recordEdgeDone))
      assert.fail(
        "Expected a separate review " + JSON.stringify(await result()),
      );
    const name = prune
      ? fa
        ? "بررسی پیوندهای خراب رکوردها"
        : "Review broken record links"
      : fa
        ? "این یادداشت برای همیشه حذف شود؟"
        : "Permanently delete this note?";
    const label = prune
      ? fa
        ? "حذف پیوندهای خراب"
        : "Remove broken links"
      : fa
        ? "حذف همیشگی"
        : "Delete permanently";
    const dialog = page.getByRole("alertdialog", { name, exact: true });
    await expect(dialog).toContainText(
      prune ? "outlineTree" : "Relationship source",
    );
    const confirm = dialog.getByRole("button", { name: label, exact: true });
    await confirm.scrollIntoViewIfNeeded();
    if (mobile) await touch(confirm);
    else await confirm.press("Enter");
    await expect(dialog).toHaveCount(0, { timeout: 30000 });
    return result();
  }
  assert.equal(await approveDeletionOfSyntheticSource(false), "deleted");
  assert.equal(await approveDeletionOfSyntheticSource(true), 1);
  assert.equal(await cleanup(), 0);
  assert.deepEqual(await list(1, "from"), []);
}
