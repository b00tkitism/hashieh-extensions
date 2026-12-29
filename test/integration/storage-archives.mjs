import assert from "node:assert/strict";
import { archiveBoundary } from "./archive-boundary.mjs";

export async function testStorageArchives(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const seed = await page.evaluate(() =>
    capabilityFixture.seedStorageArchive(),
  );
  const sections = ["device", "local", "documents"];
  const { platform, note, values } = seed;
  assert.deepEqual(values, {
    saved: "Private · شخصی",
    version: 2,
    prior: [0, 5, 199],
    pinned: true,
  });
  const empty = { saved: null, version: null, prior: [], pinned: null };
  const boundary = await archiveBoundary(page, platform, ".affine-storage");
  const labels = fa
    ? {
        export: ["داده‌های افزونه صادر شوند؟", "ذخیره بایگانی"],
        restore: ["داده‌های افزونه بازیابی شوند؟", "بازیابی موارد"],
        device: "این دستگاه",
        local: "مجموعه‌های محلی",
        documents: "یادداشت‌های انتخابی",
      }
    : {
        export: ["Export extension storage?", "Save archive"],
        restore: ["Restore extension storage?", "Restore entries"],
        device: "This device",
        local: "Local collections",
        documents: "Selected notes",
      };
  const result = () => page.evaluate(() => window.storageArchiveResult);
  const begin = (method, section) =>
    page.evaluate(
      ({ method, section }) => {
        window.storageArchiveDone = false;
        window.storageArchiveResult = capabilityFixture[method](section)
          .catch((error) => ({ code: error.code ?? error.name }))
          .finally(() => {
            window.storageArchiveDone = true;
          });
      },
      { method, section },
    );
  const decide = async (section, accept) => {
    await page.waitForFunction(
      () =>
        window.storageArchiveDone ||
        document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 60000 },
    );
    if (await page.evaluate(() => window.storageArchiveDone))
      assert.fail(
        "Storage review missing for " +
          section +
          " " +
          JSON.stringify(await result()),
      );
    const [title, label] = labels[section === "export" ? "export" : "restore"];
    const dialog = page.getByRole("alertdialog", { name: title, exact: true });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    for (const key of section === "export" ? sections : [section])
      await expect(dialog).toContainText(labels[key]);
    if (["export", "documents"].includes(section))
      await expect(dialog).toContainText(note);
    const button = accept
      ? dialog.getByRole("button", { name: label, exact: true })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0, { timeout: 20000 });
  };
  try {
    await begin("exportStorageArchive");
    await decide("export", false);
    assert.equal((await result()).status, "cancelled");
    await begin("exportStorageArchive");
    boundary.arm();
    await decide("export", true);
    const exported = await result();
    const bytes = await boundary.read(exported);
    assert(bytes.includes(Buffer.from(values.saved)));
    assert(!bytes.includes(Buffer.from("Native paragraph")));
    assert.equal(exported.sections[1].history >= 1, true);
    assert.deepEqual(
      await page.evaluate(() =>
        capabilityFixture.removeStorageArchiveSamples(),
      ),
      empty,
    );
    await boundary.choose(bytes, () => begin("inspectStorageArchive"));
    const preview = await result();
    assert.equal(preview.format, 1, JSON.stringify(preview));
    assert(preview.version);
    assert.equal(preview.bytes, bytes.length);
    assert.deepEqual(preview.values, empty);
    assert.deepEqual(
      preview.sections.map((s) => s.section),
      sections,
    );
    assert(
      preview.sections.every(
        (s) => s.entries >= 1 && s.bytes > 0 && s.conflicts === 0,
      ),
    );
    await begin("applyStorageArchive", "device");
    await decide("device", false);
    assert.deepEqual(await result(), { status: "cancelled", values: empty });
    const expected = { ...empty };
    for (const section of sections) {
      await begin("applyStorageArchive", section);
      await decide(section, true);
      if (section === "device") expected.saved = values.saved;
      if (section === "local") {
        expected.version = values.version;
        expected.prior = values.prior;
      }
      if (section === "documents") expected.pinned = true;
      assert.deepEqual(await result(), {
        status: "restored",
        values: expected,
      });
    }
  } finally {
    await boundary.cleanup();
    await page.evaluate(() => capabilityFixture.closeStorageArchive());
  }
}
