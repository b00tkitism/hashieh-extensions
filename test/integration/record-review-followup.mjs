import assert from "node:assert/strict";

export async function testRecordReviewFollowup(page, expect, mobile, fa, touch = button => button.tap()) {
  const raised = process.argv.includes("--raised-record-quotas");
  const cloud = await page.evaluate(() => capabilityFixture.workspace().kind === "cloud");
  if (cloud) await expect.poll(() => page.evaluate(() => capabilityFixture.containsNotes([])), { timeout: 30000 }).toBe(true);
  const start = await page.evaluate(() => capabilityFixture.beginReviewFollowup());
  if (!cloud) {
    assert.equal(start, "unavailable");
    console.log("Local workspace refused shared structural decisions");
    return;
  }
  const access = fa ? "اعمال دسترسی به رکوردها" : "Apply record access";
  const submit = fa ? "ارسال درخواست" : "Submit request";
  const schedule = fa ? "تأیید زمان‌بندی" : "Approve schedule";
  async function review(method, args, label, content, accept = true) {
    await page.evaluate(([key, ...params]) => {
      window.reviewFinished = false;
      window.reviewAnswer = capabilityFixture[key](...params)
        .catch(error => ({ failure: error.code ?? error.message }))
        .finally(() => { window.reviewFinished = true; });
    }, [method, ...args]);
    const result = () => page.evaluate(() => window.reviewAnswer);
    await page.waitForFunction(() => window.reviewFinished || document.querySelector('[role="alertdialog"]'), null, {timeout: 35000});
    if (await page.evaluate(() => window.reviewFinished)) assert.fail(method + " missing confirmation " + JSON.stringify(await result()));
    const dialog = page.getByRole("alertdialog");
    for (const text of content) await expect(dialog).toContainText(text);
    const button = accept ? dialog.getByRole("button", { name: label, exact: true })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else await button.press("Enter");
    await expect(dialog).toHaveCount(0, { timeout: 20000 });
    return result();
  }
  async function policy(mode, texts) {
    const revision = await review("configureReviewPolicy", [mode, raised], access, [start.local, start.destination, ...texts]);
    assert.match(revision, /^[a-f0-9-]{36}$/);
    return revision;
  }
  const inspect = index => page.evaluate(i => capabilityFixture.inspectReviewFollowup(i), index);
  const before = await policy("start", start.schemas);
  await page.evaluate(() => capabilityFixture.seedReviewFollowup());
  assert.notEqual(await policy("guard", ["approval", "connections", "copies"]), before);
  const pending = [];
  for (const [index, type] of start.schemas.entries()) {
    const entry = await page.evaluate(([i, high]) => capabilityFixture.stageReviewFollowup(i, high), [index, raised]);
    const effects = [entry.request, entry.source, entry.target, entry.child, entry.peer, entry.staged, entry.relation,
      type, start.local, start.destination, "SHA-256", String(entry.size), start.reviewer];
    if (index === 0) assert.equal(await review("submitReviewFollowup", [index], submit, effects, false), "cancelled");
    assert.equal(await review("submitReviewFollowup", [index], submit, effects), "pending");
    const result = await inspect(index);
    assert.equal(result.state, "pending");
    assert.equal(result.inherited, true);
    assert.equal(result.endpoints, 1);
    assert.equal(result.file.file, entry.staged);
    assert.match(result.file.sha256, /^[0-9a-f]{64}$/);
    assert.equal(result.file.bytes, entry.size);
    assert.equal(result.readable, "stale");
    assert.equal(result.unchanged, true);
    assert.equal(result.limits.historyDays, raised ? 45 : 30);
    assert.equal(result.events, 5);
    if (raised) {
      assert(result.limits.rows > 10000 && result.limits.rowBytes > 64 * 1024 * 1024);
      assert(result.limits.schedules > 32 && result.limits.workspaceSchedules > 128);
      assert(result.limits.workspaceJobsPerDay > 2048);
      assert(result.limits.fileSize >= entry.size);
    }
    const downstream = await review("reviewFollowupSchedule", [index, true], schedule,
      [fa ? "فقط پس از محرک تأییدشدهٔ بالادست اجرا شود" : "Only react to an approved upstream trigger", entry.tracker]);
    assert.equal(downstream.state, "active");
    const upstream = await review("reviewFollowupSchedule", [index, false], schedule, [downstream.id, entry.tracker]);
    assert.equal(upstream.state, "active");
    pending.push(result.file);
  }
  await policy("edit", [start.other, "21"]);
  for (const index of start.schemas.keys()) {
    const after = await inspect(index);
    assert.equal(after.state, "pending");
    assert.deepEqual(after.file, pending[index]);
    assert.equal(after.readable, "stale");
    assert.equal(after.limits.historyDays, 21);
    assert.equal(after.unchanged, true);
  }
  for (const index of start.schemas.keys())
    assert.equal(await page.evaluate(i => capabilityFixture.triggerReviewFollowup(i), index), "ok");
  for (const index of start.schemas.keys()) {
    const run = () => page.evaluate(i => capabilityFixture.reviewFollowupExecution(i), index);
    await expect.poll(async () => (await run())?.states, {timeout: 75000, intervals: [1000, 2500, 5000]})
      .toEqual(["completed", "waiting"]);
    const execution = await run();
    assert.equal(execution.same, true);
    assert.equal(execution.applied, true);
    const cancel = fa ? "لغو اجراهای باقی‌مانده در این زنجیره" : "Cancel remaining runs in this chain";
    assert.equal(await review("cancelReviewFollowup", [index, execution.job], cancel, [execution.job]), "active");
    const final = await run();
    assert.deepEqual(final.states, ["completed", "cancelled"]);
    assert.equal(final.stop, "cancelled");
    assert.equal(final.applied, true);
  }
  await policy("revoke", [start.reviewer]);
  for (const index of start.schemas.keys()) {
    const after = await inspect(index);
    assert.equal(after.state, "permission_denied");
    assert.equal(after.file, undefined);
    assert.equal(after.readable, "stale");
    assert.equal(after.unchanged, true);
  }
  console.log("Reviewed transfers, files, references, links, job chains, quotas and selective revocation passed for two schemas");
}
