import assert from "node:assert/strict";

/** Observe only the synthetic tray entry. Installation, ownership and
 * activation still go through the ordinary Electron menu and its command. */
export async function installNativeActions(electronApplication, page) {
  await electronApplication.evaluate(({ Tray }) => {
    if (globalThis.__testNativeMenu)
      throw new Error("Native menu hook already installed");
    const previous = Tray.prototype.setContextMenu;
    const state = (globalThis.__testNativeMenu = { previous });
    Tray.prototype.setContextMenu = function (menu) {
      state.item = menu?.items.find(
        (row) =>
          row.label === "org.example.capability-consumer · Native action · کنش",
      );
      return previous.call(this, menu);
    };
  });
  page.nativeTray = (press = false) =>
    electronApplication.evaluate((_, trigger) => {
      const item = globalThis.__testNativeMenu.item;
      if (trigger && item?.enabled) item.click();
      return !!item?.enabled;
    }, press);
  page.nativeBadge = () =>
    electronApplication.evaluate(({ app }) => app.getBadgeCount());
  return async () => {
    delete page.nativeTray;
    delete page.nativeBadge;
    await electronApplication.evaluate(({ Tray }) => {
      Tray.prototype.setContextMenu = globalThis.__testNativeMenu.previous;
      delete globalThis.__testNativeMenu;
    });
  };
}

export async function testNativeActions(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  await page.bringToFront();
  assert(await page.evaluate(() => capabilityFixture.nativeActionsSupported()));
  const available = await page.evaluate(() =>
    capabilityFixture.prepareNativeActions(),
  );
  const desktop = available.platform === "desktop",
    android = available.platform === "android";
  const labels = fa
    ? {
        tray: "افزودن کنش به منوی سیستم",
        badge: "نمایش نشان برنامه",
        deepLink: "فعال‌سازی پیوند برنامه",
        shortcut: "افزودن میان‌بر به صفحهٔ اصلی",
        run: "اجرای کنش خارجی",
        sharedFile: "دریافت فایل اشتراک‌گذاری‌شده",
      }
    : {
        tray: "Add a tray action",
        badge: "Show an app badge",
        deepLink: "Enable an app link",
        shortcut: "Add a launcher shortcut",
        run: "Run an external action",
        sharedFile: "Receive a shared file",
      };
  const timeout = 20000;
  const state = () =>
    page.evaluate(() => capabilityFixture.nativeActionState());
  const begin = (kind) =>
    page.evaluate((key) => capabilityFixture.beginNativeAction(key), kind);
  const release = () =>
    page.evaluate(() => capabilityFixture.releaseNativeAction());
  const cancel = () =>
    page.evaluate(() => capabilityFixture.cancelNativeAction());
  const dispose = () =>
    page.evaluate(() => capabilityFixture.disposeNativeCommand());
  const done = async () => {
    await expect
      .poll(async () => (await state()).result, { timeout })
      .toBeDefined();
    return (await state()).result;
  };
  const value = async () => {
    const result = await done();
    assert("value" in result, JSON.stringify(result));
    return result.value;
  };
  const modal = (kind) => page.getByRole("alertdialog", { name: labels[kind] });
  const review = async (kind, accept = true, detail) => {
    const dialog = modal(kind);
    if (kind !== "run")
      await expect
        .poll(
          async () => {
            if (await dialog.isVisible()) return "ready";
            return (await state()).result ?? "waiting";
          },
          { timeout },
        )
        .toBe("ready");
    await expect(dialog).toBeVisible({ timeout });
    if (kind !== "badge" && kind !== "sharedFile") {
      await expect(dialog).toContainText(available.commandId);
      await expect(dialog).toContainText("Native action · کنش");
    }
    if (detail) await expect(dialog).toContainText(detail);
    const ok = dialog.locator(".ext-accept");
    await ok.evaluate((button) => button.click());
    await expect(dialog).toBeVisible();
    const button = accept ? ok : dialog.locator(".ext-footer .ext-button");
    if (mobile) await touch(button);
    else await button.press("Enter");
    await expect(dialog).toHaveCount(0, { timeout });
  };
  const calls = async (expected) =>
    expect.poll(async () => (await state()).calls, { timeout }).toBe(expected);
  try {
    assert.equal(available.deepLink, desktop || android);
    assert.equal(available.sharedFile, android);
    assert.equal(available.shortcut, android);
    assert.equal(available.tray, desktop);
    for (const kind of [
      "tray",
      "deepLink",
      "shortcut",
      "badge",
      "sharedFile",
    ]) {
      if (available[kind]) continue;
      await begin(kind);
      assert.equal((await done()).code, "unavailable", kind);
    }
    if (!desktop && !android) return;
    const initial = (await state()).calls;
    await begin("deepLink");
    await review("deepLink", false);
    assert.equal(await value(), null);
    await begin("deepLink");
    await review("deepLink");
    const link = await value();
    assert(link.active);
    assert.match(
      link.url,
      /^affine(?:-(?:dev|internal|beta|canary))?:\/\/plugin\/org\.example\.capability-consumer\/action\/capability-consumer\.native-test$/,
    );
    await page.openNativeAction(link.url);
    await review("run", false, link.url);
    await calls(initial);
    await page.openNativeAction(link.url);
    await review("run", true, link.url);
    await calls(initial + 1);
    await cancel();
    assert(!(await state()).active);

    if (desktop) {
      await begin("tray");
      await review("tray");
      assert((await value()).active);
      await expect.poll(() => page.nativeTray(), { timeout }).toBe(true);
      assert(await page.nativeTray(true));
      await calls(initial + 2);
      await dispose();
      await expect.poll(() => page.nativeTray(), { timeout }).toBe(false);
      assert(!(await state()).active);
      if (available.badge) {
        const before = await page.nativeBadge();
        await begin("badge");
        await review("badge");
        const response = await done();
        if (response.value) {
          assert(response.value.active);
          await expect.poll(() => page.nativeBadge(), { timeout }).toBe(7);
          await release();
        } else assert.equal(response.code, before ? "conflict" : "unavailable");
        await expect.poll(() => page.nativeBadge(), { timeout }).toBe(before);
      }
    }

    if (android) {
      await begin("shortcut");
      await review("shortcut");
      assert((await value()).active);
      await release();
      assert(!(await state()).active);
      await begin("sharedFile");
      assert.equal(await value(), null);
      const text = "Share · فایل آزمایشی";
      const file = await page.sendNativeFile(text);
      await begin("sharedFile");
      await review("sharedFile", true, file);
      const copy = await value();
      assert.equal(copy.size, Buffer.byteLength(text));
      assert.equal(copy.type, "text/plain");
      assert.equal(copy.text, text);
      assert.match(copy.name, /\.txt$/);
      await begin("sharedFile");
      assert.equal(await value(), null);
    }
  } finally {
    await release();
    await dispose();
  }
}
