import assert from "node:assert/strict";

/** Exercise native focus and committed text through the public SDK consumer. */
export async function testEditingContexts(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  assert(
    await page.evaluate(() => capabilityFixture.editingContextsSupported()),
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
  const fields = await page.evaluate(() =>
    capabilityFixture.newEditingFields(),
  );
  if (cloud) await ready([fields.id]);
  await page.evaluate((id) => capabilityFixture.goToNote(id), fields.id);
  const state = () =>
    page.evaluate(() => capabilityFixture.editingFieldState());
  const read = () =>
    page.evaluate(
      (fields) => capabilityFixture.readEditingFields(fields),
      fields,
    );
  const db = page
    .locator('editor-host [data-block-id="' + fields.db + '"]')
    .first();
  const table = page
    .locator('editor-host [data-block-id="' + fields.table + '"]')
    .first();
  const title = page
    .locator("doc-title rich-text")
    .filter({ hasText: "Document" })
    .first();
  const outside = page
    .locator("editor-host affine-paragraph rich-text")
    .filter({ hasText: "Outside" })
    .first();
  const panel = page.locator(".affine-ext-completions");
  const visible = { timeout: 18000 };
  const settle = () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(true)),
          ),
        ),
    );
  const write = (text) => page.keyboard.insertText(text);
  const hit = (area) => (mobile ? touch(area) : area.click());
  const focus = async (area, kind) => {
    await expect(area).toBeVisible(visible);
    await area.evaluate(node => node.scrollIntoView({
      block: "center", inline: "nearest", behavior: "instant",
    }));
    await settle();
    if (!mobile && kind === "database") await area.dblclick();
    else await hit(area);
    await settle();
    if(mobile && (kind === "title" || kind === "table")) {
      // The WebView can dismiss its on-screen keyboard or a completion
      // before the next tap reaches the field. Check the actual insertion
      // point before typing. Never send text to the previous field.
      await expect.poll(async () => {
        if (await area.evaluate(node =>
            node.contains(document.activeElement) &&
            node.contains(getSelection()?.anchorNode))) return true;
        await hit(area);
        await settle();
        return false;
      },{...visible,intervals:[300,450,700]}).toBe(true);
    } else if (kind === "table") {
      await hit(area);
      await settle();
    }
    await page.keyboard.press("End");
    await settle();
    if (mobile && kind === "title") {
      await expect.poll(()=>area.evaluate(node => {
        const caret=getSelection();
        if (!caret?.anchorNode || !node.contains(caret.anchorNode)) return false;
        const rest=document.createRange();
        rest.selectNodeContents(node);
        rest.setStart(caret.anchorNode,caret.anchorOffset);
        return rest.toString().trim().length===0;
      }),visible).toBe(true);
    }
  };
  await expect(table).toContainText("Spare", { timeout: 24000 });
  await expect(db).toContainText("Task", visible);

  // The registration never handles paragraph input.
  await focus(outside);
  if (mobile) {
    const paragraph = await outside.evaluate(node =>
      node.closest("affine-paragraph").getAttribute("data-block-id"));
    await page.evaluate(([id, block]) =>
      capabilityFixture.suggestionCaret(id, block, "Outside".length), [fields.id, paragraph]);
    await expect.poll(() => page.evaluate(() => capabilityFixture.selection()?.offset)).toBe("Outside".length);
  }
  await write(" ->");
  await expect(outside).toContainText("Outside ->");
  await settle();
  assert.deepEqual((await state()).replaced, []);
  const values = {};
  const visit = async (area, kind, target, base) => {
    await focus(area, kind);
    await write("!");
    await expect(panel.getByRole("status")).toHaveText(
      "بررسی <strong> " + target,
      visible,
    );
    assert.equal(await panel.locator("strong").count(), 0);
    const input = kind === "textarea";
    const has = async (text) => {
      if (input) await expect(area).toHaveValue(text, visible);
      else await expect(area).toContainText(text, visible);
    };
    await has(base + "!");
    await write("->");
    await has(base + "!→");
    await expect(panel).toHaveCount(0, visible);
    await write(" :ok");
    const options = panel.getByRole("option");
    await expect(options).toHaveCount(2, visible);
    await expect(options.first()).toHaveText("واژه <b>");
    assert.equal(await panel.locator("b").count(), 0);
    await expect(options.first()).toHaveAttribute("aria-selected", "true");
    if (mobile) {
      await touch(options.first());
    } else {
      await page.keyboard.press("ArrowDown");
      await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
      await page.keyboard.press("Enter");
    }
    const result = base + "!→ " + (mobile ? "اول" : "Second");
    await has(result);
    await expect(panel).toHaveCount(0, visible);
    values[target] = result;
  };

  try {
    await visit(title, "title", "document-title", "Document");
    await visit(
      table.locator("td rich-text").first(),
      "table",
      "table-cell",
      "Cell",
    );
    const databaseTitle = db.locator("affine-database-title textarea").first();
    const row = db.locator('[data-testid="title"]').first();
    const detail = db.locator('[data-testid="rich-text"]').first();
    if (mobile && (await databaseTitle.isDisabled())) {
      // Native mobile database editing is experimental and off by default.
      // Leave that setting untouched and confirm the read-only renderers.
      await expect(databaseTitle).toBeDisabled();
      for (const cell of [row, detail]) {
        await expect(cell).toBeAttached(visible);
        assert(
          await cell.evaluate(
            (node) => node.readonly && !node.isEditing$.value,
          ),
        );
      }
      await touch(row.locator("rich-text").first());
      await settle();
      assert(await row.evaluate((node) => !node.isEditing$.value));
      // The native warning can stay open under an emulated touch pointer.
      // Open the detail card and dismiss it using the app's own controls.
      const warning = "Mobile database editing is not supported yet";
      const notice = page.locator("li[data-sonner-toast] [data-animated]")
        .filter({ hasText: warning }).first();
      await settle();
      if (await notice.isVisible()) {
        await hit(notice);
        const detail = page.locator("header").filter({ hasText: warning }).first();
        await expect(detail).toBeVisible(visible);
        await page.keyboard.press("Escape");
        await expect(detail).toBeHidden(visible);
      }
      const { checked, replaced, asked } = await state();
      assert(
        ![...checked, ...replaced].some((field) =>
          field.target.startsWith("database-"),
        ),
      );
      assert(!asked.some((item) => item.startsWith("database-")));
    } else {
      await visit(databaseTitle, "textarea", "database-title", "Database");
      await visit(
        row.locator("rich-text").first(),
        "database",
        "database-row-title",
        "Task",
      );
      await visit(
        detail.locator("rich-text").first(),
        "database",
        "database-text",
        "Detail",
      );
    }

    const status = await state();
    for (const target of Object.keys(values)) {
      const matches = status.replaced.filter(
        (field) => field.target === target,
      );
      assert.equal(matches.length, 1, target);
      const [field] = matches;
      assert.equal(field.docId, fields.id);
      if (target === "table-cell") assert.equal(field.blockId, fields.table);
      if (target.startsWith("database-"))
        assert.equal(field.blockId, fields.db);
      if (
        ["database-row-title", "database-text", "table-cell"].includes(target)
      ) {
        assert(field.rowId);
        assert(field.columnId);
      }
      assert(status.checked.some((item) => item.target === target));
      assert(status.asked.includes(target + "/ok"));
    }
    await expect.poll(read, visible).toEqual({
      title: values["document-title"],
      table: [
        [values["table-cell"], "Spare"],
        ["A", "B"],
      ],
      database: values["database-title"] ?? "Database",
      row: values["database-row-title"] ?? "Task",
      details: values["database-text"] ?? "Detail",
      outside: "Outside ->",
    });

    if (values["database-title"]) {
      // Move the caret to a different identical suffix between native input
      // and the host's next frame. That earlier suffix must stay untouched.
      await focus(databaseTitle, "textarea");
      await write(" -> old -");
      await settle();
      const count = (await state()).checked.length;
      await databaseTitle.evaluate((input) => {
        const earlier = input.value.indexOf("->") + 2;
        input.addEventListener(
          "input",
          () => input.setSelectionRange(earlier, earlier),
          { once: true },
        );
      });
      await write(">");
      await expect
        .poll(async () => (await state()).checked.length, visible)
        .toBeGreaterThan(count);
      await expect(databaseTitle).toHaveValue(
        values["database-title"] + " -> old ->",
      );
      assert.equal((await state()).replaced.length, Object.keys(values).length);
    }

    await focus(title, "title");
    await write(" :slow");
    await expect
      .poll(async () => (await state()).asked, visible)
      .toContain("document-title/slow");
    await write("x");
    await expect
      .poll(async () => (await state()).cancelled, visible)
      .toBeGreaterThan(0);
    await expect(panel.getByRole("option")).toHaveCount(2, visible);
    await expect(panel).not.toContainText("Late answer");
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0, visible);
    await expect(title).toContainText(":slowx");
    await write(" :again");
    await expect(panel.getByRole("option")).toHaveCount(2, visible);
    await page.evaluate(() => capabilityFixture.stopEditingFields());
    await expect(panel).toHaveCount(0);
    await write("->");
    await expect(title).toContainText(":again->");
    await settle();
    assert.equal((await state()).replaced.length, Object.keys(values).length);
    console.log("Verified editing fields", { cloud, mobile, fa });
  } finally {
    await page.evaluate(() => capabilityFixture.stopEditingFields());
  }
}
