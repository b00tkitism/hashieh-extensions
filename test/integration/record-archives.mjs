import assert from "node:assert/strict";
import { archiveBoundary } from "./archive-boundary.mjs";

export async function testRecordArchives(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const seed = await page.evaluate(() => capabilityFixture.seedRecordArchive());
  assert.equal(seed.file, "Attached · سند");
  const boundary = await archiveBoundary(
    page,
    seed.platform,
    ".affine-records",
  );
  const labels = fa
    ? {
        export: ["رکوردهای افزونه صادر شوند؟", "ذخیره بایگانی"],
        files: ["فایل‌های پیوست بازیابی شوند؟", "بازیابی فایل‌ها"],
        rows: ["بازبینی تغییرات رکوردها", "اعمال تغییرات"],
      }
    : {
        export: ["Export extension records?", "Save archive"],
        files: ["Restore attached files?", "Restore files"],
        rows: ["Review record changes", "Apply changes"],
      };
  const result = () => page.evaluate(() => window.recordArchiveResult);
  const begin = (method) =>
    page.evaluate((method) => {
      window.recordArchiveDone = false;
      window.recordArchiveResult = capabilityFixture[method]()
        .catch((error) => ({ code: error.code ?? error.name }))
        .finally(() => {
          window.recordArchiveDone = true;
        });
    }, method);
  const decide = async (kind, accept) => {
    await page.waitForFunction(
      () =>
        window.recordArchiveDone ||
        document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 60_000 },
    );
    if (await page.evaluate(() => window.recordArchiveDone))
      assert.fail(kind + " missing review " + JSON.stringify(await result()));
    const [title, label] = labels[kind];
    const dialog = page.getByRole("alertdialog", { name: title, exact: true });
    await expect(dialog).toBeVisible({ timeout: 25_000 });
    await expect(dialog).toContainText(kind === "export" ? "sample" : seed.id);
    if (kind === "files") await expect(dialog).toContainText("text/plain");
    if (kind === "rows") await expect(dialog).toContainText("Copy · نسخه");
    const button = accept
      ? dialog.getByRole("button", { name: label, exact: true })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0, { timeout: 25_000 });
  };
  try {
    await begin("exportRecordArchive");
    await decide("export", false);
    const rejected = await result();
    assert.equal(rejected.status, "cancelled");
    assert(rejected.files >= 1 && rejected.records >= 2);
    assert(rejected.types.includes("sample"));
    await begin("exportRecordArchive");
    boundary.arm();
    await decide("export", true);
    const accepted = await result();
    const bytes = await boundary.read(accepted);
    assert(
      accepted.progress.some(
        (item) =>
          item.stage === "export" &&
          item.type === "sample" &&
          item.total === item.completed,
      ),
    );
    assert(bytes.includes(Buffer.from("Attached · سند")));
    assert.equal(
      await page.evaluate(() => capabilityFixture.editArchivedRecord()),
      seed.id,
    );
    await boundary.choose(bytes, () => begin("inspectRecordArchive"));
    const dry = await result();
    assert.equal(dry.status, "ready", JSON.stringify(dry));
    assert.equal(dry.title, "Changed · تغییر");
    assert.equal(dry.asset, null);
    assert.equal(dry.format, 1);
    assert.equal(dry.stage, "records");
    assert.equal(dry.referenceUpdates, 0);
    assert(accepted.warnings.includes("references"));
    assert(dry.version);
    assert.equal(dry.summary.records, accepted.records);
    assert.equal(dry.summary.files, accepted.files);
    assert.equal(dry.skipped, 0);
    assert(dry.progress.some((item) => item.stage === "verify"));
    await begin("applyRecordArchive");
    await decide("files", true);
    await decide("rows", true);
    assert.deepEqual(await result(), {
      status: "finished",
      id: seed.id,
      title: "Copy · نسخه",
      parentId: seed.parentId,
      file: seed.file,
      renewed: true,
    });
  } finally {
    await boundary.cleanup();
    await page.evaluate(() => capabilityFixture.closeRecordArchive());
  }
}
