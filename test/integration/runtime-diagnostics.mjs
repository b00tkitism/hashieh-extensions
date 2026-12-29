import assert from "node:assert/strict";

export async function testRuntimeDiagnostics(
  page,
  expect,
  mobile,
  fa,
  touch = (element) => element.tap(),
) {
  const wait = { timeout: 30000 };
  const read = () =>
    page.evaluate(() => capabilityFixture.readRuntimeDiagnostics());
  const press = async (target) => {
    await expect(target).toBeVisible(wait);
    await target.scrollIntoViewIfNeeded();
    if (mobile) await touch(target);
    else {
      await target.focus();
      await page.keyboard.press("Enter");
    }
  };
  assert(
    await page.evaluate(() => capabilityFixture.runtimeDiagnosticsSupported()),
  );
  assert.equal(
    await page.evaluate(() =>
      capabilityFixture
        .readRuntimeDiagnostics(true)
        .catch((error) => error.name),
    ),
    "AbortError",
  );
  const workspace = await page.evaluate(() => capabilityFixture.workspace());
  const connection = workspace.kind === "cloud" ? "online" : "local";
  await expect
    .poll(async () => (await read()).workspace, wait)
    .toBe(connection);
  const initial = await read();
  const root = mobile
    ? page
        .getByRole("dialog")
        .filter({ has: page.locator("[data-settings-target]") })
    : page.getByTestId("setting-modal");
  try {
    await page.evaluate(() => capabilityFixture.setRuntimeExample(true));
    const state = await read();
    assert.equal(state.workspace, connection);
    assert.equal(state.device, "online");
    assert.equal(state.deviceStorage.status, "ready");
    assert.equal(state.localCollections.status, "ready");
    assert(state.deviceStorage.bytes > initial.deviceStorage.bytes);
    assert(
      state.localCollections.bytes >= initial.localCollections.bytes + 4096,
    );
    for (const n of [
      state.queued,
      state.running,
      state.stalled,
      state.scheduledRetries,
      state.retriesWaiting,
      state.droppedEvents,
    ])
      assert(Number.isSafeInteger(n) && n >= 0);
    if (state.platform !== "desktop") {
      assert(state.unsupported.includes("system-shortcuts"));
      assert(state.unsupported.includes("desktop-backups"));
      assert(state.recovery.includes("desktop"));
    } else {
      assert(!state.unsupported.includes("system-shortcuts"));
      assert(!state.unsupported.includes("desktop-backups"));
    }
    assert.equal(
      state.unsupported.includes("mobile-actions"),
      !["mobile", "android", "ios"].includes(state.platform),
    );
    assert.deepEqual(
      await page.evaluate(() =>
        capabilityFixture.openSettingsPage({ page: "extensions" }),
      ),
      { status: "opened" },
    );
    const row = root.locator(
      "article[data-plugin=" + JSON.stringify(initial.id) + "]",
    );
    const expand = row.locator(".ext-summary button[aria-expanded]");
    await expect(expand).toBeVisible(wait);
    if ((await expand.getAttribute("aria-expanded")) === "false")
      await press(expand);
    const panel = row.locator("[data-plugin-performance]");
    if ((await panel.getAttribute("open")) === null)
      await press(panel.locator("summary"));
    const check = panel.getByRole("button", {
      name: fa ? "بررسی وضعیت اجرا" : "Check runtime status",
      exact: true,
    });
    const output = panel.getByRole("status");
    await press(check);
    await expect(output).toContainText(
      fa ? "فضای ذخیره‌سازی دستگاه" : "Device storage",
      wait,
    );
    await expect(output).toContainText(
      fa ? "تحویل ناموفق رویدادها" : "Failed event deliveries",
    );
    await expect(output).toHaveAttribute("aria-busy", "false");
    await expect(output).not.toContainText("Private device example");
    await expect(output).not.toContainText("runtime-example-");
    for (const feature of state.unsupported)
      await expect(output).toContainText(feature);
    if (!mobile) await expect(check).toBeFocused();
    await press(panel.locator("summary"));
    await expect(output).toHaveCount(0, wait);
  } finally {
    if (await root.count()) {
      if (mobile) await press(root.getByTestId("page-header-back"));
      else await page.keyboard.press("Escape");
      await expect(root).toHaveCount(0, wait);
    }
    await page.evaluate(() => capabilityFixture.setRuntimeExample(false));
  }
}
