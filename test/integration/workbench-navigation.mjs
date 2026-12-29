import assert from "node:assert/strict";

export async function testWorkbenchNavigation(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  assert(
    await page.evaluate(() => capabilityFixture.workbenchNavigationSupported()),
  );
  const cloud = await page.evaluate(
    () => capabilityFixture.workspace().kind === "cloud",
  );
  const ready = (ids) =>
    expect
      .poll(
        () => page.evaluate((ids) => capabilityFixture.containsNotes(ids), ids),
        { timeout: 30000 },
      )
      .toBe(true);
  if (cloud) await ready([]);
  const targets = await page.evaluate(() =>
    capabilityFixture.newWorkbenchTargets(),
  );
  const { id, tag, collection, tagName, collectionName } = targets;
  if (cloud) await ready([id]);
  const start = async () => {
    await page.evaluate((id) => capabilityFixture.goToNote(id), id);
    await expect(
      page
        .locator("editor-host")
        .filter({ hasText: "Navigation start" })
        .first(),
    ).toBeVisible({ timeout: 24000 });
  };
  await start();
  if (mobile) {
    const results = await page.evaluate(async () => {
      const code = async (promise) =>
        promise.then(
          () => "ok",
          (e) => e.code,
        );
      return [
        await code(capabilityFixture.workbenchLayout()),
        await code(capabilityFixture.workbenchSidebar("navigation", true)),
        await code(capabilityFixture.workbenchSidebar("tools", false)),
      ];
    });
    assert.deepEqual(results, ["unavailable", "unavailable", "unavailable"]);
  } else {
    const current = () =>
      page.evaluate(() => capabilityFixture.workbenchLayout());
    const set = (which, visible) =>
      page.evaluate(
        ({ which, visible }) =>
          capabilityFixture.workbenchSidebar(which, visible),
        { which, visible },
      );
    const initial = await current();
    const expected = { ...initial };
    const panels = {
      navigation: page.getByTestId("app-sidebar-float-mask"),
      tools: page
        .locator('[data-handle-position="left"][data-open]')
        .filter({ has: page.locator('[data-testid^="sidebar-tab-content-"]') })
        .first(),
    };
    try {
      for (const which of ["tools", "navigation"]) {
        for (const visible of [!initial[which], initial[which]]) {
          await set(which, visible);
          expected[which] = visible;
          await expect(panels[which]).toHaveAttribute(
            "data-open",
            String(visible),
          );
          assert.deepEqual(await current(), expected);
        }
      }
    } finally {
      for (const which of ["navigation", "tools"])
        await set(which, initial[which]);
    }
  }

  const open = (destination) =>
    page.evaluate(
      (target) => capabilityFixture.workbenchRoute(target),
      destination,
    );
  const tab = (name) =>
    mobile
      ? page
          .locator("header [data-active]")
          .filter({ hasText: new RegExp("^" + name + "$", "i") })
          .first()
      : page.getByTestId("workspace-" + name + "-button").first();
  const active = async (name) => {
    await expect(tab(name)).toBeVisible({ timeout: 15000 });
    await expect(tab(name)).toHaveAttribute("data-active", "true");
  };
  const named = async (name) => {
    await expect(
      page.getByText(name, { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible({ timeout: 15000 });
  };

  await open({ kind: "all" });
  await active("docs");
  await open({ kind: "trash" });
  await expect(tab("docs")).not.toBeVisible();
  await named(fa ? "سطل زباله" : "Trash");
  await open({ kind: "tags" });
  await active("tags");
  if (mobile) {
    await touch(tab("docs"));
    await active("docs");
  }
  await open({ kind: "tag", id: tag });
  if (mobile) {
    await expect(tab("tags")).not.toBeVisible();
    await named(tagName);
  } else {
    await active("tags");
    await expect(
      page
        .locator('header [data-active="true"]')
        .getByText(tagName, { exact: true }),
    ).toBeVisible();
  }
  await open({ kind: "collections" });
  await active("collections");
  await open({ kind: "collection", id: collection });
  if (mobile) {
    await expect(tab("collections")).not.toBeVisible();
    await named(collectionName);
  } else {
    // An empty collection uses the native placeholder with its own heading.
    const name = page.getByTestId("collection-name");
    await expect(name).toBeVisible();
    await expect(name).toHaveText(collectionName);
  }
  await start();
}
