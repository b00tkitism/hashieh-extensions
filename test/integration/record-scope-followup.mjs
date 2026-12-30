import assert from "node:assert/strict";

export async function testRecordScopeFollowup(page, expect, mobile, fa, touch = b => b.tap()) {
  const cloud = await page.evaluate(() => capabilityFixture.workspace().kind === "cloud");
  if (!cloud) {
    assert.equal(await page.evaluate(() => capabilityFixture.setupScopeFollowup()), "unavailable");
    return;
  }
  await expect.poll(() => page.evaluate(() => capabilityFixture.containsNotes([])), { timeout: 30000 }).toBe(true);
  async function review(method, args, texts, accept = true) {
    await page.evaluate(([name, ...parameters]) => {
      window.followupFinished = false;
      window.followupResult = capabilityFixture[name](...parameters)
        .catch(error => ({ failure: error.code ?? error.message }))
        .finally(() => { window.followupFinished = true; });
    }, [method, ...args]);
    const result = () => page.evaluate(() => window.followupResult);
    await page.waitForFunction(() => window.followupFinished || document.querySelector('[role="alertdialog"]'));
    if (await page.evaluate(() => window.followupFinished)) assert.fail("Missing scope review " + JSON.stringify(await result()));
    const dialog = page.getByRole("alertdialog", { name: fa ? "دسترسی به رکوردهای مشترک تغییر کند؟" : "Change shared record access?", exact: true });
    for (const text of texts) await expect(dialog).toContainText(text);
    const button = accept ? dialog.getByRole("button", { name: fa ? "اعمال دسترسی به رکوردها" : "Apply record access", exact: true })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else await button.press("Enter");
    await expect(dialog).toHaveCount(0);
    return result();
  }
  const enrolled = await review("setupScopeFollowup", [], ["synthetic-lead", "counterReaders", "sampleTube", "parcelBag"]);
  assert.match(enrolled, /^[a-f0-9-]{36}$/);
  assert.deepEqual(await page.evaluate(() => capabilityFixture.prepareScopeFollowup()), {
    next: true, results: ["sampleTube", "parcelBag"].map(type => ({ type, choices: [2, 1], assigned: true, limits: true })),
  });
  assert.equal(await review("editScopeFollowup", ["member"], ["synthetic-reader"], false), "cancelled");
  assert.equal(await page.evaluate(() => capabilityFixture.recordPolicyVersion()), enrolled);
  const added = await review("editScopeFollowup", ["member"], ["synthetic-reader", enrolled]);
  assert.match(added, /^[a-f0-9-]{36}$/);
  assert.notEqual(added, enrolled);
  const changed = await review("editScopeFollowup", ["options"], ["Released", "retired", added]);
  assert.match(changed, /^[a-f0-9-]{36}$/);
  assert.notEqual(changed, added);
  assert.deepEqual(await page.evaluate(() => capabilityFixture.verifyScopeFollowup()), {
    cursor: "stale", member: true, prior: "next", retired: "choice", selected: "released",
    options: [["released", "Released", false], ["next", "Next", true], ["before", "Renamed", false]],
  });
  console.log("Scoped record administration and choices verified for two synthetic schemas");
}
