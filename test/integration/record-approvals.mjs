import assert from "node:assert/strict";

/** Requester side in the native client. Multiple distinct reviewer accounts
 * and races run against PostgreSQL in the authenticated gateway tests. */
export async function testRecordApprovals(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const seed = await page.evaluate(() =>
    capabilityFixture.beginRecordApproval(),
  );
  if (seed.local) {
    assert.equal(seed.result, "unavailable");
    console.log("Shared approvals unavailable in a local workspace");
    return;
  }
  const title = fa ? "بررسی درخواست رکورد" : "Review record request";
  const labels = fa
    ? {
        submit: "ارسال درخواست",
        revise: "جایگزینی درخواست",
        cancel: "لغو درخواست",
      }
    : {
        submit: "Submit request",
        revise: "Replace request",
        cancel: "Cancel request",
      };
  const check = () =>
    page.evaluate(() => capabilityFixture.checkRecordApproval());
  const change = async (action, accept = true) => {
    await page.evaluate((kind) => {
      window.approvalDone = false;
      window.approvalResult = capabilityFixture
        .changeRecordApproval(kind)
        .catch((error) => ({ code: error.code ?? error.name }))
        .finally(() => {
          window.approvalDone = true;
        });
    }, action);
    await page.waitForFunction(
      () =>
        window.approvalDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 35000 },
    );
    if (await page.evaluate(() => window.approvalDone))
      assert.fail(
        "Missing " +
          action +
          " review " +
          JSON.stringify(await page.evaluate(() => window.approvalResult)),
      );
    const dialog = page.getByRole("alertdialog", { name: title, exact: true });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    for (const text of [
      seed.requestId,
      seed.recordId,
      seed.reviewer,
      "Original",
      action === "submit" ? "Review A" : "Review B",
    ])
      await expect(dialog).toContainText(text);
    if (action === "cancel")
      await expect(dialog).toContainText("Fixture complete");
    const button = accept
      ? dialog.getByRole("button", { name: labels[action], exact: true })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0, { timeout: 20000 });
    return page.evaluate(() => window.approvalResult);
  };
  assert.equal(await change("submit", false), "declined");
  assert.deepEqual(await check(), { pending: false, events: [] });
  assert.equal(await change("submit"), "pending");
  const original = await check();
  assert.deepEqual(original, {
    pending: true,
    events: ["submit"],
    state: "pending",
    revision: original.revision,
    decisions: [],
    same: true,
    before: "Original · ابتدا",
    after: "Review A",
    row: "Original · ابتدا",
  });
  assert.deepEqual(
    await page.evaluate(() => capabilityFixture.rejectSelfDecision()),
    ["conflict", "conflict"],
  );
  assert.equal(await change("revise"), "pending");
  const revised = await check();
  assert.notEqual(revised.revision, original.revision);
  assert.deepEqual(revised, {
    ...original,
    events: ["revise"],
    revision: revised.revision,
    after: "Review B",
  });
  assert.equal(await change("cancel"), "cancelled");
  assert.deepEqual(await check(), {
    ...revised,
    pending: false,
    state: "cancelled",
    events: ["cancel", "revise"],
    before: null,
    after: null,
  });
  console.log(
    "Native request submission, rejected self votes, revision, inbox and cancellation",
  );
}
