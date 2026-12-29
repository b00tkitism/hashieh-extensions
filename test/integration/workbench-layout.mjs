import assert from "node:assert/strict";

export async function testWorkbenchLayout(page, expect, mobile, fa) {
  assert(await page.evaluate(() => capabilityFixture.layoutSupported()));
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
  const id = await page.evaluate(() => capabilityFixture.newLayoutDoc());
  if (cloud) await ready([id]);
  await page.evaluate((id) => capabilityFixture.goToNote(id), id);
  const documents = page
    .locator("editor-host")
    .filter({ hasText: "Workspace layout sample" });
  await expect(documents.first()).toBeVisible({ timeout: 24000 });
  const read = () => page.evaluate(() => capabilityFixture.layoutState());
  const current = (state) => state.tabs.find((tab) => tab.active);
  const change = (command) =>
    page.evaluate(
      (cmd) =>
        capabilityFixture
          .arrangeLayout(cmd)
          .catch((e) => ({ code: e.code ?? e.name, issue: e.message })),
      command,
    );
  const applied = { status: "applied" };
  const panes = async (n) => {
    let state;
    await expect
      .poll(
        async () => {
          state = await read().catch(() => null);
          return state && current(state)?.panes.length;
        },
        { timeout: 16000 },
      )
      .toBe(n);
    return state;
  };
  const initial = await panes(1);
  const first = current(initial).panes[0];
  assert.equal(first.kind, "document");
  assert.equal(first.active, true);
  assert.equal(first.docId, id);
  assert.equal(first.fraction, 1);
  assert.deepEqual(Object.keys(first).sort(), [
    "active",
    "docId",
    "fraction",
    "id",
    "kind",
  ]);
  const split = { action: "split", version: initial.version, paneId: first.id };
  const desktop = await page.evaluate(() =>
    Boolean(window.__apis?.ui?.getTabViewsMeta),
  );
  assert.equal(initial.desktop, desktop);
  if (!initial.desktop) {
    assert.equal(initial.tabs.length, 1);
    assert.equal((await change(split)).code, "unavailable");
    assert.equal(current(await read()).panes[0].docId, id);
    console.log("Verified native layout read and unsupported split");
    return;
  }
  assert(!mobile);
  assert.deepEqual(await change(split), applied);
  await expect(documents).toHaveCount(2, { timeout: 16000 });
  let state = await panes(2);
  assert.deepEqual(
    current(state).panes.map((p) => p.docId),
    [id, id],
  );
  assert.equal((await change(split)).code, "stale");
  const parent = await page.evaluate(() => capabilityFixture.newLayoutDoc());
  if (cloud) await ready([parent]);
  await page.evaluate(
    ({ id, parent, fa }) =>
      capabilityFixture.mountDocumentHeader({ id, parent }, fa),
    { id, parent, fa },
  );
  const headers = page.locator(".ext-doc-header");
  await expect(headers).toHaveCount(1, { timeout: 12000 });
  const arrange = async (action, index, extra = {}) => {
    const active = await panes(2);
    const cmd = {
      action,
      paneId: current(active).panes[index].id,
      version: active.version,
      ...extra,
    };
    assert.deepEqual(await change(cmd), applied);
    return panes(2);
  };
  state = await arrange("resize", 0, { fraction: 0.6 });
  assert(Math.abs(current(state).panes[0].fraction - 0.6) < 0.0001);
  state = await arrange("focusPane", 0);
  assert(current(state).panes[0].active);
  state = await arrange("movePane", 0, { before: null });
  assert(current(state).panes[1].active);
  await expect(headers).toHaveCount(1);
  await page.evaluate(() => capabilityFixture.closeDocumentHeader());
  await expect(headers).toHaveCount(0);
  const review = async (cmd, allow, target) => {
    await page.evaluate((cmd) => {
      window.pendingLayout = undefined;
      capabilityFixture.arrangeLayout(cmd).then(
        (result) => {
          window.pendingLayout = result;
        },
        (e) => {
          window.pendingLayout = { code: e.code ?? e.name, issue: e.message };
        },
      );
    }, cmd);
    await page.waitForFunction(
      () =>
        window.pendingLayout || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 22000 },
    );
    const result = () => page.evaluate(() => window.pendingLayout);
    assert.equal(await result(), undefined);
    const dialog = page.getByRole("alertdialog");
    if (target) await expect(dialog).toContainText(target);
    const accept = dialog.locator(".ext-accept");
    await expect(accept).toHaveText(fa ? "بستن" : "Close");
    if (allow) await accept.press("Enter");
    else await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.pendingLayout);
    await expect(dialog).toHaveCount(0);
    assert.deepEqual(await result(), allow ? applied : { status: "cancelled" });
  };
  state = await panes(2);
  const close = {
    action: "closePane",
    version: state.version,
    paneId: current(state).panes[0].id,
  };
  await review(close, false, id);
  assert.deepEqual(await read(), state);
  await expect(documents).toHaveCount(2);
  // A fresh renderer signals that startup is in progress. Do not treat
  // a guarded first boot as a clean window, even with no visible drafts.
  await expect
    .poll(() => page.evaluate(() => window.__apis.ui.canCloseWorkspacePane()), {
      timeout: 25000,
    })
    .toBe(true);
  await review(close, true, id);
  await panes(1);
  await expect(documents).toHaveCount(1);
  assert.equal((await change(close)).code, "stale");
  console.log(
    "Verified split, single header, focus, resize, move, cancel and close",
  );
  await exerciseTabs(page, expect, read, change, review);
}

async function exerciseTabs(page, expect, read, change, review) {
  // The driver supplies two inactive native tabs in the disposable window.
  // The independent extension sees only the public SDK views.
  const initial = await read();
  const before = initial.tabs.length;
  const foreground = await page.evaluate(async () => {
    const ui = window.__apis.ui;
    const active = (await ui.getTabViewsMeta()).activeWorkbenchId;
    for (const pathname of ["/all", "/trash"]) {
      await ui.addTab({
        show: false,
        view: { title: "Workspace", path: { pathname } },
      });
    }
    return active;
  });
  const tabs = async (count) => {
    let state;
    await expect
      .poll(
        async () => {
          state = await read().catch(() => null);
          return state?.tabs.length;
        },
        { timeout: 25000 },
      )
      .toBe(count);
    return state;
  };
  const pair = (state) => state.tabs.slice(-2).map((t) => t.panes[0].kind);
  let state = await tabs(before + 2);
  assert.deepEqual(pair(state), ["all", "trash"]);
  const moved = await change({
    action: "moveTab",
    version: state.version,
    tabId: state.tabs.at(-1).id,
    before: state.tabs.at(-2).id,
  });
  assert.deepEqual(moved, { status: "applied" });
  state = await tabs(before + 2);
  assert.deepEqual(pair(state), ["trash", "all"]);
  const focused = await change({
    action: "focusTab",
    version: state.version,
    tabId: state.tabs.at(-1).id,
  });
  assert.deepEqual(focused, { status: "applied" });
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await window.__apis.ui.getTabViewsMeta()).activeWorkbenchId,
      ),
    )
    .not.toBe(foreground);
  await page.evaluate((id) => window.__apis.ui.showTab(id), foreground);
  for (const count of [before + 2, before + 1]) {
    state = await tabs(count);
    const close = {
      action: "closeTab",
      version: state.version,
      tabId: state.tabs.at(-1).id,
    };
    await review(close, false);
    assert.equal((await read()).tabs.length, count);
    await review(close, true);
    await tabs(count - 1);
  }
  console.log("Verified native tab move, focus, cancel and close");
}
