import assert from "node:assert/strict";

export async function testNativeCommands(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  assert(
    await page.evaluate(() => capabilityFixture.nativeCommandsSupported()),
  );
  const catalog = await page.evaluate(() =>
    capabilityFixture.nativeCommandList(),
  );
  const open = { id: "workbench.open.v1", destination: { kind: "all" } };
  const sidebar = {
    id: "workbench.sidebar.v1",
    sidebar: "navigation",
    visible: true,
  };
  const state = { id: "workbench.sidebarState.v1" };
  const search = { id: "workbench.search.v1" };
  for (const request of [open, sidebar, state, search]) {
    const entries = catalog.filter((item) => item.id === request.id);
    assert.equal(entries.length, 1);
    assert(entries[0].title);
  }
  assert.equal(
    catalog.find((item) => item.id === search.id).title,
    fa ? "باز کردن جستجوی سریع" : "Open quick search",
  );
  const ready = (ids) =>
    expect
      .poll(
        () => page.evaluate((ids) => capabilityFixture.containsNotes(ids), ids),
        { timeout: 30000 },
      )
      .toBe(true);
  const cloud = await page.evaluate(
    () => capabilityFixture.workspace().kind === "cloud",
  );
  if (cloud) await ready([]);
  const id = await page.evaluate(() =>
    capabilityFixture.newNativeCommandNote(),
  );
  if (cloud) await ready([id]);
  const editor = page
    .locator("editor-host")
    .filter({ hasText: "Native command origin" })
    .first();
  const start = async () => {
    await page.evaluate((id) => capabilityFixture.goToNote(id), id);
    await expect(editor).toBeVisible({ timeout: 24000 });
  };
  await start();
  const available = (request) =>
    page.evaluate(
      (request) => capabilityFixture.nativeAvailability(request),
      request,
    );
  const run = (request) =>
    page.evaluate(
      (request) => capabilityFixture.runNativeCommand(request),
      request,
    );
  const error = (request) =>
    page.evaluate(
      (request) =>
        capabilityFixture.runNativeCommand(request).then(
          () => "ok",
          (e) => e.code,
        ),
      request,
    );
  const disabled = {
    available: false,
    reason: "unavailable",
    message: fa ? "کنش در دسترس نیست" : "Action unavailable",
  };
  const enabled = { available: true };

  assert(await page.evaluate(() => capabilityFixture.cancelledNativeCommand()));
  assert.deepEqual(await available(open), enabled);
  assert.deepEqual(await available(search), enabled);
  await expect(editor).toBeVisible();
  const input = page
    .getByTestId(mobile ? "search-header" : "cmdk-quick-search")
    .locator("input")
    .first();
  await expect(input).not.toBeVisible();
  // A blocking native dialog must survive both a probe and a run.
  await page.evaluate(() => {
    const dialog = document.createElement("dialog");
    dialog.dataset.commandBlocker = "";
    dialog.textContent = "Unsaved draft";
    document.body.append(dialog);
    dialog.showModal();
  });
  const blocker = page.locator("dialog[data-command-blocker]");
  try {
    assert.deepEqual(await available(search), disabled);
    assert.equal(await error(open), "unavailable");
    await expect(blocker).toBeVisible();
  } finally {
    await blocker.evaluate((dialog) => {
      dialog.close();
      dialog.remove();
    });
  }

  if (mobile) {
    for (const request of [sidebar, state]) {
      assert.deepEqual(await available(request), disabled);
      assert.equal(await error(request), "unavailable");
    }
  } else {
    assert.deepEqual(await available(state), enabled);
    const initial = await page.evaluate(() =>
      capabilityFixture.nativeSidebarState(),
    );
    const request = { ...sidebar, visible: !initial.navigation };
    assert.deepEqual(await available(request), enabled);
    assert.deepEqual(await run(state), { ...state, ...initial });
    try {
      assert.deepEqual(await run(request), request);
      await expect(page.getByTestId("app-sidebar-float-mask")).toHaveAttribute(
        "data-open",
        String(request.visible),
      );
      assert.deepEqual(await run(state), {
        ...state,
        ...initial,
        navigation: request.visible,
      });
    } finally {
      await run({ ...sidebar, visible: initial.navigation });
    }
  }

  const opened = { ...search, status: "opened" };
  const sheet = page.locator("dialog[data-plugin-sheet]");
  try {
    if (mobile) {
      await page.evaluate(() => capabilityFixture.showSidebarTree());
      await touch(page.locator("button.ext-launcher"));
      await expect(sheet).toBeVisible();
    }
    assert.deepEqual(await run(search), opened);
    if (mobile) await expect(sheet).not.toBeVisible();
    await expect(input).toBeVisible({ timeout: 15000 });
    await input.fill("آزمون");
    await expect(input).toHaveValue("آزمون");
    if (mobile) {
      // The launcher hides on Search. Restore the existing native sheet
      // to cover a repeat request while the user is already on that page.
      await sheet.evaluate((dialog) => dialog.showModal());
      await expect(sheet).toBeVisible();
    }
    assert.deepEqual(await available(search), enabled);
    if (mobile) await expect(sheet).toBeVisible();
    assert.deepEqual(await run(search), opened);
    if (mobile) await expect(sheet).not.toBeVisible();
    await expect(input).toHaveValue("آزمون");
  } finally {
    if (mobile) await page.evaluate(() => capabilityFixture.stopSidebarTree());
  }
  if (mobile) {
    const cancel = page
      .getByTestId("search-header")
      .getByText(fa ? "لغو" : "Cancel", { exact: true });
    await touch(cancel);
  } else await input.press("Escape");
  await expect(input).not.toBeVisible({ timeout: 15000 });
  await expect(editor).toBeVisible({ timeout: 15000 });
  assert.deepEqual(await run(open), { id: open.id, status: "opened" });
  const docs = mobile
    ? page
        .locator("header [data-active]")
        .filter({ hasText: /^Docs$/ })
        .first()
    : page.getByTestId("workspace-docs-button").first();
  await expect(docs).toHaveAttribute("data-active", "true", { timeout: 15000 });
  await start();
}
