import assert from "node:assert/strict";

export async function testSyncDiagnostics(
  page,
  expect,
  mobile,
  fa,
  touch = (node) => node.tap(),
) {
  assert(
    await page.evaluate(() => capabilityFixture.syncDiagnosticsSupported()),
  );
  const workspace = await page.evaluate(() => capabilityFixture.workspace());
  const cloud = workspace.kind === "cloud";
  const timeout = 30000;
  const ready = (ids) =>
    expect
      .poll(
        () => page.evaluate((ids) => capabilityFixture.containsNotes(ids), ids),
        { timeout },
      )
      .toBe(true);
  if (cloud) await ready([]);
  const summary = await page.evaluate(() => capabilityFixture.syncStatus());
  assert.equal(summary.status, "ready");
  assert.equal(summary.pending, null);
  assert.equal(summary.stalled, null);
  assert.deepEqual(summary.notes, []);
  const note = await page.evaluate(() => capabilityFixture.newSyncNote());
  const { id } = note;
  if (cloud) await ready([id]);
  const read = () =>
    page.evaluate((id) => capabilityFixture.syncStatus(id), id);
  const observed = () =>
    page.evaluate(() => capabilityFixture.syncObservations());
  await expect
    .poll(async () => (await read()).notes[0]?.status, { timeout })
    .toBe("synced");
  const initial = await read();
  assert.equal(initial.connection, cloud ? "online" : "local");
  assert.deepEqual(initial.notes, [
    {
      docId: id,
      problem: null,
      status: "synced",
      retry: null,
      lastSuccessAt: initial.lastSuccessAt,
    },
  ]);
  assert.ok(initial.lastSuccessAt > 0);
  assert.equal(initial.pending, 0);
  assert.equal(initial.stalled, 0);
  try {
    await page.evaluate((id) => capabilityFixture.watchSyncStatus(id), id);
    await expect
      .poll(async () => (await observed()).first, { timeout })
      .toEqual(initial.notes[0]);
    await page.evaluate(
      ({ id, blockId }) => capabilityFixture.updateSyncNote(id, blockId),
      note,
    );
    await expect
      .poll(
        async () => {
          const next = await observed();
          return (
            next.updates >= 2 &&
            next.first?.status === "synced" &&
            next.first?.lastSuccessAt > initial.lastSuccessAt
          );
        },
        { timeout },
      )
      .toBe(true);
  } finally {
    await page.evaluate(() => capabilityFixture.stopSyncStatus());
  }
  const done = await observed();
  const review = async (target, accept) => {
    await page.evaluate((target) => {
      window.syncReviewDone = false;
      window.syncReview = capabilityFixture
        .retrySync(target)
        .catch((error) => ({ code: error.code ?? error.name }))
        .finally(() => {
          window.syncReviewDone = true;
        });
    }, target);
    await page.waitForFunction(
      () =>
        window.syncReviewDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout },
    );
    const result = () => page.evaluate(() => window.syncReview);
    if (!cloud || target.kind === "note") {
      assert(await page.evaluate(() => window.syncReviewDone));
      assert.deepEqual(await result(), { code: "unavailable" });
      return;
    }
    if (await page.evaluate(() => window.syncReviewDone))
      assert.fail("Missing workspace review " + JSON.stringify(await result()));
    const dialog = page.getByRole("alertdialog", {
      name: fa ? "همگام‌سازی دوباره امتحان شود؟" : "Retry synchronization?",
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(workspace.id);
    await expect(dialog).toContainText(
      fa ? "هیچ دادهٔ محلی پاک نمی‌شود." : "No local data is cleared.",
    );
    await expect(dialog).not.toContainText("Keep these edits");
    const button = accept
      ? dialog.getByRole("button", {
          name: fa ? "تلاش دوباره" : "Retry",
          exact: true,
        })
      : dialog.locator(".ext-close");
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    assert.deepEqual(await result(), accept ? "requested" : "cancelled");
    await expect(dialog).toHaveCount(0);
  };
  await review({ kind: "note", docId: id }, false);
  await review({ kind: "workspace" }, false);
  if (cloud) {
    await review({ kind: "workspace" }, true);
    await ready([id]);
  }
  assert.equal(
    await page.evaluate(
      ({ id, blockId }) => capabilityFixture.syncNoteText(id, blockId),
      note,
    ),
    "✓ Keep these edits",
  );
  assert.deepEqual(await observed(), done);
}
