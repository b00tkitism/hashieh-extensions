import assert from "node:assert/strict";

export async function testRecordOffline(
  page,
  expect,
  mobile,
  fa,
  touch = (element) => element.tap(),
) {
  const cloud = await page.evaluate(() => capabilityFixture.workspace().kind === "cloud");
  const ready = await page.evaluate(() => capabilityFixture.primeOfflinePage());
  if (!cloud) {
    assert.deepEqual(ready, { quotas: "unavailable", cache: "unavailable" });
    return;
  }
  assert.deepEqual(ready, {
    support: "session", persistent: false,
    count: 1, active: true, capacity: true, reset: true,
  });
  const context = page.context();
  const workspaceId = await page.evaluate(() => capabilityFixture.workspace().id);
  let id, pending;
  try {
    await context.setOffline(true);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
    const {
      id: row,
      token: draft,
      ...cached
    } = await page.evaluate(() => capabilityFixture.readOfflinePage());
    id = row;
    pending = draft;
    assert.deepEqual(cached, {
      fields: ["title"],
      keys: ["id", "schemaVersion", "type", "values", "version"],
      state: "pending",
      remote: "offline",
    });
  } finally {
    await context.setOffline(false);
  }
  await page.waitForFunction(
    (workspaceId) =>
      navigator.onLine && globalThis.capabilityFixture?.workspace?.()?.id === workspaceId,
    workspaceId,
    { timeout: 30000 },
  );
  await expect
    .poll(
      () =>
        page.evaluate(
          ({ workspaceId, pending }) =>
            globalThis.capabilityFixture?.checkOfflineReconnect?.(workspaceId, pending) ?? false,
          { workspaceId, pending },
        ),
      { timeout: 30000 },
    )
    .toBe(true);
  assert.deepEqual(
    await page.evaluate(
      ({ pending, id }) => capabilityFixture.recoverOfflineConflict(pending, id),
      { pending, id },
    ),
    {
      state: "conflict",
      stale: true,
      edit: "Local edit",
      current: "Shared edit",
    },
  );
  const token = await page.evaluate(() => capabilityFixture.discardOfflineConflict());
  const dialog = page.getByRole("alertdialog", {
    name: fa ? "این پیش‌نویس کنار گذاشته شود؟" : "Discard this draft?",
    exact: true,
  });
  await expect(dialog).toContainText(token, { timeout: 20000 });
  const discard = dialog.getByRole("button", {
    name: fa ? "حذف پیش‌نویس" : "Discard draft",
    exact: true,
  });
  await discard.scrollIntoViewIfNeeded();
  if (mobile) await touch(discard);
  else await discard.press("Enter");
  await expect(dialog).toHaveCount(0);
  assert.ok(await page.evaluate(() => capabilityFixture.confirmOfflineCleanup()));
  console.log("record quotas and offline page · disconnect, draft conflict and recovery");
}
