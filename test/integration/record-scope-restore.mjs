import assert from "node:assert/strict";
import { archiveBoundary } from "./archive-boundary.mjs";

/** Restore a real file into a fresh, authorized workspace under the same release. */
export async function testScopedRestore({ page, expect, mobile, fa, openDestination }) {
  const ui = fa ? {
    authorize: "اعمال دسترسی به رکوردها",
    export: "ذخیره بایگانی",
    apply: "اعمال تغییرات",
  } : {
    authorize: "Apply record access",
    export: "Save archive",
    apply: "Apply changes",
  };
  const begin = (name, ...args) => page.evaluate(([name, ...args]) => {
    window.scopeFinished = false;
    window.scopeResult = capabilityFixture[name](...args)
      .catch(error => ({ failure: error.code ?? error.message }))
      .finally(() => { window.scopeFinished = true; });
  }, [name, ...args]);
  const result = () => page.evaluate(() => window.scopeResult);
  async function accept(label) {
    await page.waitForFunction(
      () => window.scopeFinished || document.querySelector('[role="alertdialog"]'),
    );
    if (await page.evaluate(() => window.scopeFinished))
      assert.fail("Missing review " + JSON.stringify(await result()));
    const dialog = page.getByRole("alertdialog");
    const button = dialog.getByRole("button", { name: label, exact: true });
    await expect(button).toBeVisible();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await button.tap();
    else await button.press("Enter");
  }
  async function prepare(source) {
    await expect.poll(() => page.evaluate(() => capabilityFixture.containsNotes([])),
      {timeout:30000}).toBe(true);
    assert.equal(await page.evaluate(() => capabilityFixture.recordPolicyVersion()), null);
    await begin("approveRecordAccess", null);
    await accept(ui.authorize);
    assert.match(await result(), /^[a-f0-9-]{36}$/);
    return page.evaluate(source => capabilityFixture.prepareScopedArchive(source), source);
  }
  const ids = await prepare(true);
  const boundary = await archiveBoundary(page, mobile ? "mobile" : "web", ".affine-records");
  try {
    await begin("exportRecordArchive");
    boundary.arm();
    await accept(ui.export);
    const saved = await result();
    assert.equal(saved.records, 3);
    const bytes = await boundary.read(saved);
    await openDestination();
    assert.equal(await prepare(false), null);
    await boundary.choose(bytes, () => begin("restoreScopedArchive"));
    // The parent and its dependent cannot share a dry run.
    await accept(ui.apply);
    await accept(ui.apply);
    assert.deepEqual(await result(), Object.values(ids).sort());
    assert.deepEqual(
      await page.evaluate(ids => capabilityFixture.checkScopedArchive(ids), ids),
      { value: 12, counter: 2, label: "نمونه", parent: ids.parent,
        issue: {field: "correction", code: "approval"} },
    );
    console.log("New workspace restored the scoped chain, reallocated counters and retained approval rules");
  } finally { await boundary.cleanup(); }
}
