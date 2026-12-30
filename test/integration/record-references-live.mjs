import assert from "node:assert/strict";

/** An empty disposable workspace with the public capability fixture. */
export async function testRecordReferencesLive({ page, expect, mobile, fa, openMember }) {
  const cloud = await page.evaluate(() => capabilityFixture.workspace().kind === "cloud");
  const use = async button => {
    await button.scrollIntoViewIfNeeded();
    if (mobile) await button.tap();
    else await button.press("Enter");
  };
  async function review(restrict) {
    await page.evaluate(restrict => {
      window.referenceReview = (restrict
        ? capabilityFixture.restrictReference()
        : capabilityFixture.approveRecordAccess(null)
      ).catch(error => error.code);
    }, restrict);
    const dialog = page.getByRole("alertdialog", {
      name: fa ? "دسترسی به رکوردهای مشترک تغییر کند؟" : "Change shared record access?",
    });
    await expect(dialog).toContainText("sample", { timeout: 15000 });
    if (restrict) await expect(dialog).toContainText("code");
    await use(dialog.getByRole("button", {
      name: fa ? "اعمال دسترسی به رکوردها" : "Apply record access", exact: true,
    }));
    await expect(dialog).toHaveCount(0);
    assert.match(await page.evaluate(() => window.referenceReview), /^[a-f0-9-]{36}$/);
  }
  if (cloud) {
    await expect.poll(() => page.evaluate(() => capabilityFixture.containsNotes([])),
      { timeout: 30000 }).toBe(true);
    assert.equal(await page.evaluate(() => capabilityFixture.recordPolicyVersion()), null);
    await review(false);
  }
  const { refs, code } = await page.evaluate(() => capabilityFixture.enableRecordReferences());
  async function search(view) {
    if (mobile) {
      const home = view.locator('input[type="search"]').first();
      await expect(home).toBeVisible({ timeout: 15000 });
      await home.locator("..").tap();
    } else {
      // The public fixture can be ready before this window has hotkeys.
      await view.getByTestId("slider-bar-quick-search-button").click({ timeout: 20000 });
    }
    const input = view.getByTestId(mobile ? "search-header" : "cmdk-quick-search").locator("input").first();
    await input.fill("live");
    const panel = view.getByRole("region", { name: "Record references" });
    const result = name => panel.getByRole("article", { name, exact: true });
    await expect(result("Site")).toBeVisible({ timeout: 15000 });
    await expect(panel.getByRole("article")).toHaveCount(2);
    await expect(result("بازدید")).toContainText(code);
    return { panel, result };
  }
  const member = cloud && (await openMember()).page;
  let held;
  if (member) {
    // Send only stable references. This account obtains its own versions.
    await member.evaluate(refs => capabilityFixture.followReferences(refs), refs);
    held = await search(member);
  }
  const preview = target => page.evaluate(
    target => capabilityFixture.requestNativePreview(target).catch(error => error.code),
    target,
  );
  const modal = page.getByTestId("peek-view-modal");
  const first = await preview(refs[0]);
  assert.match(first, /^[a-f0-9-]{36}$/);
  await expect(modal).toContainText("بازدید");
  await expect(modal).toContainText(code);
  if (member) {
    await review(true);
    await expect.poll(() => page.evaluate(
      id => capabilityFixture.previewStatus().events.find(event => event.id === id)?.reason, first,
    )).toBe("expired");
    await expect(held.panel.getByRole("article")).toHaveCount(0, { timeout: 10000 });
    await expect(held.panel).not.toContainText(code);
    assert.equal(await member.evaluate(() => capabilityFixture.selectedReferences()), 0);
    await member.evaluate(() => capabilityFixture.refreshReferences());
    await expect(held.result("Site")).toBeVisible();
    await expect(held.panel.getByRole("article")).toHaveCount(1);
    await expect(held.panel).not.toContainText("بازدید");
    await expect(held.panel).not.toContainText(code);
    await member.evaluate(() => capabilityFixture.stopReferences());
    await member.close();
    await page.evaluate(() => capabilityFixture.refreshReferences());
  } else await page.evaluate(() => capabilityFixture.closeNativePreview());
  await expect(modal).not.toBeVisible();
  const { panel, result } = await search(page);
  assert.equal(await page.evaluate(() => capabilityFixture.renameReference()), "ok");
  await use(result("Site").getByRole("button", { name: "Select" }));
  await expect(result("Site")).toHaveCount(0);
  assert.equal(await page.evaluate(() => capabilityFixture.selectedReferences()), 0);
  await page.evaluate(() => capabilityFixture.refreshReferences());
  await use(result("Updated site").getByRole("button", { name: "Select" }));
  await expect.poll(() => page.evaluate(() => capabilityFixture.selectedReferences())).toBe(1);
  await page.evaluate(() => capabilityFixture.stopReferences());
  await expect(panel).toHaveCount(0);
}
