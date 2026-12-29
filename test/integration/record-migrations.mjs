import assert from "node:assert/strict";

/** Separate, real fixture releases. The second release enrolls its new
 * definition before invoking this check in the same disposable workspace. */
export async function testRecordMigrations(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
  upgrade = false,
) {
  const seed = await page.evaluate(() =>
    capabilityFixture.seedRecordMigration(),
  );
  const version = upgrade ? 2 : 1;
  assert.equal(seed.schemaVersion, version, "Wrong synthetic release");
  const expected = {
    id: seed.id,
    version,
    values: { [upgrade ? "after" : "before"]: seed.value },
  };
  if (seed.state !== "version") {
    assert.deepEqual(seed.state, expected);
    console.log("Record schema", version, "already active");
    return;
  }
  const names = fa
    ? upgrade
      ? ["طرح رکوردها ارتقا یابد؟", "ارتقای طرح"]
      : ["طرح قبلی بازیابی شود؟", "بازیابی طرح"]
    : upgrade
      ? ["Upgrade record schema?", "Upgrade schema"]
      : ["Restore the previous schema?", "Restore schema"];
  const read = () =>
    page.evaluate(() => capabilityFixture.readRecordMigration());
  const preview = async () => {
    const job = await page.evaluate(() =>
      capabilityFixture.previewRecordMigration(),
    );
    assert.equal(job.type, "archiveStep");
    assert.equal(job.direction, upgrade ? "upgrade" : "rollback");
    assert.equal(job.fromVersion, upgrade ? 1 : 2);
    assert.equal(job.toVersion, version);
    assert.deepEqual(job.renames, [
      upgrade
        ? { from: "before", to: "after" }
        : { from: "after", to: "before" },
    ]);
    assert.deepEqual(job.optional, ["added"]);
    assert.equal(job.total, 1);
    return job.completed;
  };
  const apply = async (accept, abort = false) => {
    await page.evaluate((interrupt) => {
      window.migrationDone = false;
      window.migrationResult = capabilityFixture
        .applyRecordMigration(interrupt)
        .catch((error) => ({ code: error.code ?? error.name }))
        .finally(() => {
          window.migrationDone = true;
        });
    }, abort);
    await page.waitForFunction(
      () =>
        window.migrationDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 35000 },
    );
    if (await page.evaluate(() => window.migrationDone))
      assert.fail(
        "Missing migration review " +
          JSON.stringify(await page.evaluate(() => window.migrationResult)),
      );
    const dialog = page.getByRole("alertdialog", {
      name: names[0],
      exact: true,
    });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    for (const text of ["archiveStep", "before", "after", "added"])
      await expect(dialog).toContainText(text);
    const button = accept
      ? dialog.getByRole("button", { name: names[1], exact: true })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0, { timeout: 20000 });
    return page.evaluate(() => window.migrationResult);
  };
  try {
    const current = await preview();
    assert.deepEqual(await apply(false), { result: "cancelled", steps: [] });
    assert.equal(await read(), "version");
    if (!current) {
      assert.equal(await preview(), 0);
      assert.deepEqual(await apply(true, true), {
        result: "interrupted",
        steps: [{ completed: 1, total: 1 }],
      });
      assert.equal(await read(), "version");
    }
    assert.equal(await preview(), 1);
    assert.deepEqual(await apply(true), { result: "complete", steps: [] });
    assert.deepEqual(await read(), expected);
    console.log(
      "Record migration",
      upgrade ? "upgrade" : "rollback",
      "resumed and verified",
    );
  } finally {
    await page.evaluate(() => capabilityFixture.closeRecordMigration());
  }
}
