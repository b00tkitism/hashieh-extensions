import assert from "node:assert/strict";

/** Separate application checks. The SDK consumer never sees native models.
 * No external address is approved or contacted by this scenario. */
export async function testCanvasElements(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  assert(
    await page.evaluate(() =>
      capabilityFixture.nativeCanvasElementsSupported(),
    ),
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
  const { id, target, other, pen, field, math, attachment, box } =
    await page.evaluate(() => capabilityFixture.newCanvasElements());
  if (cloud) await ready([id, target, other]);
  const read = () =>
    page.evaluate((id) => capabilityFixture.readCanvasElements(id), id);
  const initial = await read();
  const item = (rows, key) => rows.find((row) => row.id === key);
  assert.deepEqual(item(initial, field).content, ["نوشته روی بوم", "Text box"]);
  assert.deepEqual(item(initial, math).content, ["x^2 + y^2"]);
  assert.equal(item(initial, pen).element.kind, "highlighter");
  assert.deepEqual(item(initial, pen).element.style, {
    stroke: "#ffb400",
    strokeWidth: 16,
  });
  if (attachment) {
    const file = item(initial, attachment).element;
    assert.equal(file.name, "نمونه.txt");
    assert.equal(file.size, 5);
    assert.equal(file.mime, "text/plain");
  }
  const link = (pageId) => ({
    flavour: "affine:embed-linked-doc",
    props: { pageId, caption: "کارت" },
  });
  const result = () => page.evaluate(() => window.canvasResult);
  const review = async (block, ref) => {
    await page.evaluate(
      ({ id, block, ref }) => {
        const fixture = capabilityFixture;
        window.canvasDone = false;
        window.canvasResult = (
          ref
            ? fixture.updateCanvasCard(id, ref, block)
            : fixture.insertCanvasCard(id, block)
        )
          .catch((e) => ({ code: e.code ?? "error", message: e.message }))
          .finally(() => (window.canvasDone = true));
      },
      { id, block, ref },
    );
    await page.waitForFunction(
      () => window.canvasDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 17000 },
    );
    if (await page.evaluate(() => window.canvasDone))
      assert.fail("Unexpected response " + JSON.stringify(await result()));
    const dialog = page.getByRole("alertdialog", {
      name: ref
        ? fa
          ? "محتوای جاسازی‌شده تغییر کند؟"
          : "Change this embed?"
        : fa
          ? "جاسازی محتوا؟"
          : "Add an embed?",
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("بوم نمونه");
    await expect(dialog).toContainText(block.flavour);
    await expect(dialog).toContainText(JSON.stringify(box));
    if (ref) await expect(dialog).toContainText(ref.blockId);
    return dialog;
  };
  const approve = async (dialog, update = false) => {
    const label = update
      ? fa
        ? "تغییر محتوای جاسازی‌شده"
        : "Change embed"
      : fa
        ? "جاسازی"
        : "Add embed";
    const button = dialog.getByRole("button", { name: label, exact: true });
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else await button.press("Enter");
    const answer = await result();
    assert.equal(
      answer.status,
      update ? "updated" : "inserted",
      JSON.stringify(answer),
    );
    return answer.blockId;
  };
  const website = "https://example.test/guide";
  const declined = await review({
    flavour: "affine:bookmark",
    props: { url: website },
  });
  await expect(declined).toContainText(website);
  if (mobile) await touch(declined.locator(".ext-close"));
  else await page.keyboard.press("Escape");
  assert.deepEqual(await result(), { status: "cancelled" });
  assert(!(await read()).some(({ element }) => element.kind === "embed"));
  const first = await review(link(target));
  await expect(first).toContainText("برگهٔ مقصد بوم");
  const card = await approve(first);
  const state = () =>
    page.evaluate(({ id, card }) => capabilityFixture.getCanvasCard(id, card), {
      id,
      card,
    });
  const before = await state();
  assert.equal(before.block.props.pageId, target);
  const change = await review(link(other), before);
  await expect(change).toContainText("برگهٔ مقصد بوم");
  await expect(change).toContainText("Second canvas target");
  assert.equal(await approve(change, true), card);
  assert.equal((await state()).block.props.pageId, other);
  assert.equal(
    await page.evaluate(
      ({ id, ref, block }) =>
        capabilityFixture.updateCanvasCard(id, ref, block).catch((e) => e.code),
      { id, ref: before, block: link(target) },
    ),
    "stale",
  );
  const stored = item(await read(), card).element;
  assert.equal(stored.kind, "embed");
  assert.deepEqual(stored.bounds, box);
  assert(!("pageId" in stored || "props" in stored));

  await page.evaluate((id) => capabilityFixture.openCanvasElements(id), id);
  const mounted = () =>
    page.evaluate((id) => capabilityFixture.mountedCanvasElements(id), id);
  await expect.poll(mounted, { timeout: 25000 }).toBeTruthy();
  const live = await mounted();
  assert(live.ink.includes(pen) && live.cards.includes(card));
  assert(live.fields.includes(field) && live.fields.includes(math));
  if (attachment) assert(live.files.includes(attachment));
  const rendered = (key) =>
    page.locator('editor-host [data-block-id="' + key + '"]').first();
  await expect(rendered(field)).toContainText("نوشته روی بوم", {
    timeout: 20000,
  });
  await expect(rendered(card)).toContainText("Second canvas target", {
    timeout: 20000,
  });
  if (attachment)
    await expect(rendered(attachment)).toContainText("نمونه", {
      timeout: 16000,
    });
  const changed = await page.evaluate(
    (args) =>
      capabilityFixture.changeCanvasElements(...args).then(
        () => "changed",
        (e) => e.code ?? e.message,
      ),
    [id, pen, field],
  );
  if (live.readonly) {
    assert(live.reason);
    assert.equal(changed, "read_only");
    assert.deepEqual(
      item(await read(), field).content,
      item(initial, field).content,
    );
  } else {
    assert.equal(changed, "changed");
    await expect(rendered(field)).toContainText("Revised box");
    const final = await read();
    assert.deepEqual(item(final, field).content, [
      "نوشته روی بوم",
      "Revised box",
    ]);
    assert.equal(item(final, pen).element.style.stroke, "#00aa88");
  }
  await page.evaluate((other) => capabilityFixture.goToNote(other), other);
  await expect
    .poll(
      () => page.evaluate(() => capabilityFixture.workspace().activeDocId),
      { timeout: 16000 },
    )
    .toBe(other);
  await expect.poll(mounted).toBeFalsy();
  console.log("Verified native canvas elements", {
    mobile,
    cloud,
    fa,
    readOnly: live.reason,
    attachment: !!attachment,
  });
}
