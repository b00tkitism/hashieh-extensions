import assert from "node:assert/strict";
import { testWorkspaceLifecycle } from "./workspace-lifecycle.mjs";

export async function testCrossWorkspaceNotes(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const wait = { timeout: 30000 };
  const press = async (target) => {
    await expect(target).toBeVisible(wait);
    await target.scrollIntoViewIfNeeded();
    if (mobile) await touch(target);
    else {
      await target.focus();
      await page.keyboard.press("Enter");
    }
  };
  await expect
    .poll(
      () => page.evaluate(() => globalThis.scopedNotesFixture?.info().cross),
      wait,
    )
    .toBe(true);
  const ready = (ids) =>
    expect
      .poll(
        () =>
          page.evaluate((keys) => capabilityFixture.containsNotes(keys), ids),
        wait,
      )
      .toBe(true);
  // Only a new throwaway workspace and test data are used as source. The user
  // returns to the original workspace before any cross-workspace request.
  const { origin, made, sample } = await testWorkspaceLifecycle(
    page,
    expect,
    mobile,
    fa,
    touch,
    async (made) => {
      if (made.kind === "cloud") await ready([]);
      const source = await page.evaluate(() =>
        capabilityFixture.newTransferPage(),
      );
      await ready([source.id]);
      return source;
    },
  );
  assert.notEqual(origin.id, made.id);
  if (origin.kind === "cloud") await ready([]);
  const active = () => page.evaluate(() => capabilityFixture.workspace().id);
  const begin = (method, value) =>
    page.evaluate(
      ([method, value]) => {
        globalThis.crossPending = undefined;
        void scopedNotesFixture[method](value).then(
          (result) => {
            globalThis.crossPending = { result };
          },
          (error) => {
            globalThis.crossPending = {
              code: error.code ?? error.name,
              message: error.message,
            };
          },
        );
      },
      [method, value],
    );
  const pending = () => page.evaluate(() => globalThis.crossPending);
  const outcome = async () => {
    await expect.poll(pending, wait).toBeDefined();
    const reply = await pending();
    assert("result" in reply, JSON.stringify(reply));
    return reply.result;
  };
  const display = (panel) =>
    expect
      .poll(async () => {
        if (await panel.isVisible()) return "ready";
        return (await pending()) ?? "waiting";
      }, wait)
      .toBe("ready");
  const source = page.getByRole("dialog", {
    name: fa
      ? "فضای کاری مبدأ را انتخاب کنید"
      : "Choose a workspace to read from",
    exact: true,
  });
  const picker = page.locator('[data-note-selection="selected"]');
  const review = page.getByRole("alertdialog", {
    name: fa
      ? "دسترسی به این یادداشت‌ها مجاز است؟"
      : "Allow access to these notes?",
    exact: true,
  });
  const preview = page.getByRole("alertdialog", {
    name: fa
      ? "این یادداشت در فضای کاری فعلی کپی شود؟"
      : "Copy this note into the current workspace?",
    exact: true,
  });
  const choose = async () => {
    await begin("askFromWorkspace", true);
    await display(source);
    await expect(
      source.locator('[data-source-workspace="' + origin.id + '"]'),
    ).toHaveCount(0);
    const search = source.getByRole("searchbox");
    await search.fill(made.id);
    await search.blur();
    await press(source.locator('[data-source-workspace="' + made.id + '"]'));
    await display(picker);
    await expect(picker).toContainText(made.id);
    const note = picker.locator('[data-scope-choice="' + sample.id + '"]');
    await press(note);
    await expect(note).toHaveAttribute("aria-pressed", "true", wait);
    await press(picker.locator("[data-review-notes]"));
    await display(review);
    for (const id of [origin.id, made.id, sample.id])
      await expect(review).toContainText(id);
    await press(
      review.getByRole("button", {
        name: fa ? "اجازه برای ۱۵ دقیقه" : "Allow for 15 minutes",
        exact: true,
      }),
    );
    const choice = await outcome();
    assert.equal(choice.workspaceId, made.id);
    assert.equal(choice.destinationWorkspaceId, origin.id);
    assert.equal(choice.copy, true);
    assert.equal(choice.ended, false);
    assert(!choice.api.includes("append"));
    assert(!choice.api.includes("requestExport"));
  };
  const copy = async (approve) => {
    await begin("requestCopy", sample.id);
    await display(preview);
    for (const text of [
      origin.id,
      made.id,
      sample.id,
      "Native page sample",
      "نسخه.txt",
      fa ? "محتوای تخته سفید" : "whiteboard content",
      fa ? "داده‌های ذخیره‌شده توسط افزونه‌ها" : "data saved by extensions",
    ])
      await expect(preview).toContainText(text);
    if (approve)
      await press(
        preview.getByRole("button", {
          name: fa ? "کپی یادداشت" : "Copy note",
          exact: true,
        }),
      );
    else if (mobile) await press(preview.locator(".ext-close"));
    else await page.keyboard.press("Escape");
    return outcome();
  };
  try {
    await choose();
    assert.equal(await active(), origin.id);
    assert.deepEqual(
      (await page.evaluate(() => scopedNotesFixture.sourceList())).items,
      [{ workspaceId: made.id, id: sample.id, title: "Transfer · یادداشت" }],
    );
    const data = await page.evaluate(
      (id) => scopedNotesFixture.sourceRead(id),
      sample.id,
    );
    assert.equal(data.workspaceId, made.id);
    assert(data.text.includes("Native page sample"));
    assert.deepEqual(await copy(false), { status: "cancelled" });
    const created = await copy(true);
    assert.equal(created.status, "copied");
    assert.equal(created.workspaceId, origin.id);
    assert.equal(created.files, 1);
    assert.notEqual(created.id, sample.id);
    assert.equal(await active(), origin.id);
    assert.equal(
      await page.evaluate(
        (id) => scopedNotesFixture.sourceRead(id).catch((error) => error.code),
        created.id,
      ),
      "permission_denied",
    );
    await page.evaluate(() => scopedNotesFixture.sourceEnd());
    assert.equal(
      await page.evaluate(() => scopedNotesFixture.crossDetails().ended),
      true,
    );
    await ready([created.id]);
    const rows = await page.evaluate(
      (id) => capabilityFixture.transferContent(id),
      created.id,
    );
    const paragraph = rows.find((row) => row.text === "Native page sample");
    assert(paragraph && paragraph.id !== sample.first);
    assert.equal(paragraph.records.stored, "مقدار");
    assert.equal(paragraph.textRuns[0].attributes.bold, true);
    assert.equal(
      rows.find((row) => row.props.name === "نسخه.txt").props.sourceId,
      sample.sourceId,
    );
  } finally {
    await page.evaluate(() => {
      scopedNotesFixture.abort();
      Reflect.deleteProperty(globalThis, "crossPending");
    });
  }
}
