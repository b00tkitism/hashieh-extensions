import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function testWorkspaceLifecycle(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
  visit,
) {
  await page.bringToFront();
  assert(
    await page.evaluate(() => capabilityFixture.workspaceLifecycleSupported()),
  );
  const timeout = 30000;
  const labels = fa
    ? {
        choose: "انتخاب فضای کاری",
        open: "تغییر فضای کاری",
        create: "ایجاد فضای کاری",
        current: "فضای کاری کنونی",
        local: "روی این دستگاه",
        cloud: "ابری",
        search: "جست‌وجو در فضاهای کاری",
        name: "نام فضای کاری",
        review: "بازبینی فضای کاری",
        empty: "فضای کاری مطابقی یافت نشد",
        previous: "صفحهٔ قبل",
        next: "صفحهٔ بعد",
      }
    : {
        choose: "Choose a workspace",
        open: "Switch workspace",
        create: "Create workspace",
        current: "Current workspace",
        local: "On this device",
        cloud: "Cloud",
        search: "Search workspaces",
        name: "Workspace name",
        review: "Review workspace",
        empty: "No matching workspaces",
        previous: "Previous page",
        next: "Next page",
      };
  const state = (id) =>
    page.evaluate((id) => capabilityFixture.workspaceActionState(id), id);
  const initial = await state();
  const origin = initial.current;
  const { kind } = origin;
  const name = "فضای آزمایشی · " + randomUUID();
  const press = (button) => (mobile ? touch(button) : button.click());
  const begin = (command, id) =>
    page.evaluate(
      ({ command, id }) => capabilityFixture.beginWorkspaceAction(command, id),
      { command, id },
    );
  const cancel = () =>
    page.evaluate(() => capabilityFixture.cancelWorkspaceAction());
  const result = async () => {
    await expect
      .poll(async () => (await state()).result, { timeout })
      .toBeDefined();
    return (await state()).result;
  };
  const value = async () => {
    const response = await result();
    assert("value" in response, JSON.stringify(response));
    return response.value;
  };
  const dialog = (role, title) =>
    page.getByRole(role, { name: title, exact: true });
  const button = (parent, name) =>
    parent.getByRole("button", { name, exact: true });
  const waitDialog = async (panel) => {
    await expect
      .poll(
        async () => {
          if (await panel.isVisible()) return "ready";
          return (await state()).result ?? "waiting";
        },
        { timeout },
      )
      .toBe("ready");
  };
  const picker = dialog("dialog", labels.choose);
  const draft = dialog("dialog", labels.create);
  const create = dialog("alertdialog", labels.create);
  const open = dialog("alertdialog", labels.open);
  const search = picker.getByRole("searchbox", { name: labels.search });
  const pick = async () => {
    await begin("choose");
    await waitDialog(picker);
    await expect(search).toBeVisible();
  };
  const openReview = async (id) => {
    // Pending local saves can legitimately delay a switch. Only retry
    // before seeing any review and never after granting consent.
    await expect
      .poll(
        async () => {
          await begin("open", id);
          await expect
            .poll(
              async () => (await open.isVisible()) || !!(await state()).result,
            )
            .toBe(true);
          const reply = (await state()).result;
          if (reply && reply.code !== "busy")
            throw new Error(JSON.stringify(reply));
          return !!(await open.isVisible());
        },
        { timeout },
      )
      .toBe(true);
    await expect(open).toContainText(id);
    await expect(open).toContainText(labels.current);
  };
  const switchTo = async (id, from) => {
    await openReview(id);
    await expect(open).toContainText(from);
    await press(button(open, labels.open));
    assert.equal(await value(), "opening");
    await expect
      .poll(async () => (await state()).current?.id, { timeout })
      .toBe(id);
    await expect
      .poll(async () => (await state(id)).known?.open, { timeout })
      .toBe(true);
    const events = (await state()).events.slice(initial.events.length);
    assert(events.includes("close:" + from));
    assert(events.includes("open:" + id));
  };
  try {
    await begin("open", origin.id);
    assert.equal(await value(), "current");
    await pick();
    const present = picker
      .getByRole("button")
      .filter({ hasText: labels.current });
    await expect(present).toContainText(origin.id);
    const pages = picker.getByRole("status").filter({hasText:/^\d+ \/ \d+$/});
    const pageCount = Number((await pages.textContent()).split("/").at(-1));
    assert(pageCount >= 1);
    if (pageCount > 1) {
      const previous = button(picker, labels.previous);
      const next = button(picker, labels.next);
      await expect(previous).toBeDisabled();
      await press(next);
      await expect(pages).toHaveText("2 / " + pageCount);
      await expect(present).toHaveCount(0);
      await press(previous);
      await expect(pages).toHaveText("1 / " + pageCount);
      await expect(present).toContainText(origin.id);
      await press(next);
      await search.fill(origin.id);
      await expect(pages).toHaveText("1 / 1");
      await expect(present).toContainText(origin.id);
    }
    await cancel();
    assert.equal((await result()).code, "AbortError");
    await expect(picker).toHaveCount(0);
    await begin("create");
    await waitDialog(draft);
    const review = button(draft, labels.review);
    const input = draft.getByRole("textbox", { name: labels.name });
    await expect(review).toBeDisabled();
    await input.fill(name);
    await input.blur();
    const site = draft
      .getByRole("radio", { name: new RegExp(labels[kind]) })
      .first();
    await press(site);
    await expect(site).toBeChecked();
    await press(review);
    await waitDialog(create);
    await expect(create).toContainText(name);
    await expect(create).toContainText(labels[kind]);
    const accept = button(create, labels.create);
    await accept.evaluate((node) => node.click());
    await expect(create).toBeVisible();
    assert.equal((await state()).result, undefined);
    await press(accept);
    const made = await value();
    assert(made?.id && made.id !== origin.id);
    assert.equal(made.name, name);
    assert.equal(made.kind, kind);
    await expect
      .poll(async () => (await state(made.id)).known?.open, { timeout })
      .toBe(false);
    assert.equal((await state()).current.id, origin.id);
    await pick();
    await search.fill("missing-" + randomUUID());
    await expect(picker).toContainText(labels.empty);
    await search.fill(made.id);
    await search.blur();
    const selected = picker.getByRole("button").filter({ hasText: made.id });
    await expect(selected).toHaveCount(1);
    if (mobile) await touch(selected);
    else {
      await selected.focus();
      await page.keyboard.press("Enter");
    }
    const picked = await value();
    assert.equal(picked.id, made.id);
    assert.equal(picked.kind, kind);
    if (picked.name) assert.equal(picked.name, name);
    assert.equal((await state()).current.id, origin.id);
    await openReview(made.id);
    if (mobile) await touch(open.locator(".ext-button").first());
    else await page.keyboard.press("Escape");
    assert.equal(await value(), "cancelled");
    assert.equal((await state()).current.id, origin.id);
    await switchTo(made.id, origin.id);
    await expect
      .poll(async () => (await state()).current?.name, { timeout })
      .toBe(name);
    let sample;
    try {
      sample = await visit?.(made);
    } finally {
      await switchTo(origin.id, made.id);
    }
    assert.equal((await state()).current.kind, kind);
    return { origin, made, sample };
  } finally {
    await cancel();
  }
}
