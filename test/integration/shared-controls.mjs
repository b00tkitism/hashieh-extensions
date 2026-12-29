import assert from "node:assert/strict";

export async function testSharedControls(
  page,
  expect,
  mobile,
  fa,
  touch = (node) => node.tap(),
) {
  const timeout = 30000;
  const ws = await page.evaluate(() => capabilityFixture.workspace());
  assert(
    await page.evaluate(() => capabilityFixture.sharedControlsSupported()),
  );
  const ready = (ids) =>
    expect
      .poll(
        () =>
          page.evaluate((keys) => capabilityFixture.containsNotes(keys), ids),
        { timeout },
      )
      .toBe(true);
  await ready([]);
  const note = await page.evaluate(() => capabilityFixture.controlNote());
  await ready([note]);
  const state = () =>
    page.evaluate(() => capabilityFixture.sharedControlState());
  const dialog = (name) => page.getByRole("dialog", { name, exact: true });
  const parent = dialog("Fields · فیلدها");
  const options = dialog("Color · رنگ");
  const member = dialog(fa ? "انتخاب عضو" : "Choose a member");
  const relation = dialog(
    fa ? "انتخاب یادداشت مرتبط" : "Choose a related note",
  );
  const field = (name) => parent.getByRole("group", { name, exact: true });
  const color = field("Color · رنگ");
  const noteField = field("Related note · سند");
  const memberField = field("Member · عضو");
  const trigger = (field) => field.locator('button[aria-haspopup="dialog"]');
  const press = async (button) => {
    if (mobile) return touch(button);
    await button.focus();
    await page.keyboard.press("Enter");
  };
  const cancel = (dialog) =>
    press(
      dialog.getByRole("button", { name: fa ? "لغو" : "Cancel", exact: true }),
    );
  const chooseFirst = async (dialog) => {
    const row = dialog
      .getByRole("button")
      .filter({ has: page.locator("small") })
      .first();
    await expect(row).toBeVisible({ timeout });
    const id = await row.locator("small").innerText();
    assert(id);
    await row.evaluate((node) => node.click());
    await expect(dialog).toBeVisible();
    if (mobile) await touch(row);
    else {
      const search = dialog.getByRole("searchbox");
      await search.focus();
      await page.keyboard.press("ArrowDown");
      await expect(row).toBeFocused();
      await page.keyboard.press("Enter");
    }
    await expect(dialog).not.toBeVisible({ timeout });
    return id;
  };
  await page.evaluate(() => capabilityFixture.openSharedControls());
  try {
    await expect(parent).toBeVisible({ timeout });
    const progress = parent.getByRole("progressbar", {
      name: "Progress · پیشرفت",
    });
    await expect(progress).toHaveAttribute("value", "1");
    await expect(progress).toHaveAttribute("max", "4");
    await expect(
      parent.getByRole("status").filter({ hasText: "Planned · برنامه" }),
    ).toBeVisible();
    const day = parent.getByLabel("Date · تاریخ", { exact: true });
    await expect(day).toHaveValue("2026-03-04");
    await day.fill("2026-03-05");
    await expect.poll(async () => (await state()).date).toBe("2026-03-05");
    await page.evaluate(() => capabilityFixture.updateSharedControls(true));
    await expect(progress).toHaveAttribute("value", "4");
    await expect(
      parent.getByRole("status").filter({ hasText: "Done · انجام شد" }),
    ).toBeVisible();
    await expect(trigger(color)).toBeDisabled();
    assert.equal((await state()).disabled, true);
    await page.evaluate(() => capabilityFixture.updateSharedControls(false));
    await press(trigger(color));
    await expect(options).toBeVisible();
    await expect(
      options.getByRole("button", { name: /Option 3/ }),
    ).toBeDisabled();
    await options.getByRole("searchbox").fill("سبز");
    await press(options.getByRole("button", { name: /Green/ }));
    await expect(trigger(color)).toContainText("Green · سبز");
    if (!mobile) await expect(trigger(color)).toBeFocused();
    assert.equal((await state()).generic, "option-2");
    await press(
      color.getByRole("button", {
        name: fa ? /پاک کردن انتخاب/ : /Clear selection/,
      }),
    );
    assert.deepEqual((await state()).events, [
      { kind: "generic", value: "option-2" },
      { kind: "generic", value: null },
    ]);
    await page.evaluate((id) => capabilityFixture.setControlNote(id), note);
    await expect(trigger(noteField)).toContainText(
      "Control note · سند آزمایشی",
    );
    await press(trigger(noteField));
    await expect(relation).toBeVisible({ timeout });
    // Cancel immediately, including while a slow first page is arriving.
    await cancel(relation);
    await expect(relation).not.toBeVisible({ timeout });
    await expect(trigger(noteField)).toHaveAttribute("aria-disabled", "false", {
      timeout,
    });
    if (!mobile) await expect(trigger(noteField)).toBeFocused();
    assert.equal((await state()).note, note);
    assert.deepEqual(
      (await state()).events.filter((item) => item.kind === "note"),
      [],
    );
    await page.evaluate(() => capabilityFixture.setControlNote(null));
    await press(trigger(noteField));
    await expect(relation).toBeVisible({ timeout });
    await relation.getByRole("searchbox").fill("no matching note 00000 ☼");
    await expect(relation.getByRole("status")).toContainText(
      fa ? "یادداشت مطابقی" : "No matching notes",
      { timeout },
    );
    await relation.getByRole("searchbox").fill("");
    const next = relation.getByRole("button", {
      name: fa ? "صفحهٔ بعد" : "Next page",
    });
    if (await next.isEnabled()) {
      await press(next);
      const previous = relation.getByRole("button", {
        name: fa ? "صفحهٔ قبل" : "Previous page",
      });
      await expect(previous).toBeEnabled({ timeout });
      await press(previous);
    }
    const picked = await chooseFirst(relation);
    await expect
      .poll(async () => (await state()).note, { timeout })
      .toBe(picked);
    assert.deepEqual((await state()).events.at(-1), {
      kind: "note",
      value: picked,
    });
    if (ws.kind === "cloud") {
      await press(trigger(memberField));
      await expect(member).toBeVisible({ timeout });
      const user = await chooseFirst(member);
      await expect
        .poll(async () => (await state()).member, { timeout })
        .toBe(user);
      assert.deepEqual((await state()).events.at(-1), {
        kind: "member",
        value: user,
      });
    }
    assert(
      await parent.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
    );
  } finally {
    await page.evaluate(() => capabilityFixture.closeSharedControls());
  }
  await expect(parent).not.toBeVisible();
  assert((await state()).closed);
}
