import assert from "node:assert/strict";

export async function testCompatibility(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const wait = { timeout: 20000 };
  const read = (names) =>
    page.evaluate((names) => capabilityFixture.readCompatibility(names), names);
  const names = ["capability-compatibility", "settings-pages"];
  const initial = await read(names);
  assert(initial.supported);
  assert.deepEqual(initial.known, [true, true]);
  assert.deepEqual(initial.missing, []);
  assert.equal(initial.recovery, "none");
  const unknown = await read(["future-native-example", "settings-pages"]);
  assert(!unknown.supported);
  assert.deepEqual(unknown.known, [false, true]);
  assert.deepEqual(unknown.missing, ["future-native-example"]);
  assert.equal(unknown.recovery, "update-client");
  const unavailable =
    initial.platform === "desktop" ? "mobile-actions" : "desktop-backups";
  const physical = await read([unavailable]);
  assert.deepEqual(physical.known, [true]);
  assert(!physical.supported);
  assert.deepEqual(physical.missing, [unavailable]);
  assert.equal(physical.recovery, "switch-platform");
  const folderSupport = await page.evaluate(() => {
    try {
      return (
        !!globalThis.indexedDB &&
        typeof globalThis.showDirectoryPicker === "function"
      );
    } catch {
      return false;
    }
  });
  const directory = await read(["directories"]);
  assert.equal(directory.supported, folderSupport);
  assert.deepEqual(directory.missing, folderSupport ? [] : ["directories"]);
  assert.equal(directory.recovery, folderSupport ? "none" : "check-runtime");
  assert.equal(
    await page.evaluate(() => {
      try {
        capabilityFixture.readCompatibility([
          "settings-pages",
          "settings-pages",
        ]);
      } catch (error) {
        return error.code;
      }
    }),
    "invalid",
  );
  const press = async (button) => {
    await expect(button).toBeVisible(wait);
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else await button.press("Enter");
  };
  assert.deepEqual(
    await page.evaluate(() =>
      capabilityFixture.openSettingsPage({ page: "extensions" }),
    ),
    { status: "opened" },
  );
  const root = mobile
    ? page
        .getByRole("dialog")
        .filter({ has: page.locator("[data-settings-target]") })
    : page.getByTestId("setting-modal");
  const row = root.locator(`article[data-plugin="${initial.id}"]`);
  const expand = row.locator(".ext-summary button[aria-expanded]");
  await expect(expand).toBeVisible(wait);
  const closed = (await expand.getAttribute("aria-expanded")) === "false";
  if (closed) await press(expand);
  const required = row.locator("[data-required-features]");
  await expect(required).toBeVisible(wait);
  await expect(required).toContainText(
    fa ? "امکانات لازم" : "Required features",
  );
  for (const name of names) await expect(required).toContainText(name);
  await expect(row.locator("[data-compatibility-fallback]")).toHaveCount(0);
  if (closed) await press(expand);
  if (mobile) await press(root.getByTestId("page-header-back"));
  else await page.keyboard.press("Escape");
  await expect(root).toHaveCount(0, wait);
  assert.deepEqual(await read(names), initial);
}
