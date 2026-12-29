import assert from "node:assert/strict";

/** Real page commands, undo, confirmation and navigation through the SDK. */
export async function testBlockActions(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  assert(await page.evaluate(() => capabilityFixture.actionsSupported()));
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
  const data = await page.evaluate(() => capabilityFixture.newActionPage());
  const { id, target, first, child, end } = data;
  if (cloud) await ready([id, target]);
  const open = async (key) => {
    await page.evaluate((key) => capabilityFixture.goToNote(key), key);
    await expect
      .poll(
        () => page.evaluate(() => capabilityFixture.workspace().activeDocId),
        { timeout: 18000 },
      )
      .toBe(key);
  };
  const block = (id) =>
    page.locator('editor-host [data-block-id="' + id + '"]').first();
  const text = (id) => block(id).locator("rich-text").first();
  const read = (key = id) =>
    page.evaluate((key) => capabilityFixture.actionBlocks(key), key);
  const row = async (blockId, key = id) =>
    (await read(key))?.find((row) => row.id === blockId);
  const state = (blockId) =>
    page.evaluate(
      ({ id, blockId }) => capabilityFixture.actionState(id, blockId),
      { id, blockId },
    );
  const run = async (blockId, action, fields = {}) => {
    const { version, actions } = await state(blockId);
    assert(
      actions.includes(action),
      JSON.stringify({ actions, action, blockId }),
    );
    const answer = await page.evaluate(
      ({ id, input }) => capabilityFixture.requestAction(id, input),
      {
        id,
        input: { blockId, version, action, ...fields },
      },
    );
    assert.equal(answer.status, "applied");
    return answer;
  };
  await open(id);
  await expect(text(first)).toContainText("First 🌱", { timeout: 24000 });
  await expect(text(end)).toContainText("Last");
  await page.evaluate(
    ({ id, first, child }) => capabilityFixture.prepareAction(id, first, child),
    data,
  );
  await expect
    .poll(async () => (await row(first))?.textRuns?.[0]?.attributes?.bold)
    .toBe(true);
  const before = await state(first);
  assert(before.types.includes("h2") && before.types.includes("bulleted"));
  const heading = await run(first, "turn-into", { type: "h2" });
  assert.equal(heading.blockId, first);
  assert.equal((await row(first)).props.type, "h2");
  const rejected = await page.evaluate(
    ({ id, blockId, version }) =>
      capabilityFixture
        .requestAction(id, { blockId, version, action: "duplicate" })
        .catch((error) => error.code),
    { id, blockId: first, version: before.version },
  );
  assert.equal(rejected, "stale");

  const selected = () =>
    page.evaluate(() => {
      const at = capabilityFixture.selection();
      return [at?.id, at?.selected, getSelection()?.toString()];
    });
  if (!mobile) {
    await text(first).click();
    await page.evaluate(
      ({ id, first }) => capabilityFixture.actionRange(id, first),
      data,
    );
    await expect.poll(selected).toEqual([first, "irs", "irs"]);
  }
  const list = await run(first, "turn-into", { type: "bulleted" });
  const root = list.blockId;
  assert.notEqual(root, first);
  assert.deepEqual(list.ids, [{ from: first, to: root }]);
  await expect(block(first)).toHaveCount(0);
  await expect(text(root)).toContainText("First 🌱");
  const converted = await row(root);
  assert.equal(converted.flavour, "affine:list");
  assert.equal(converted.textRuns[0].attributes.bold, true);
  if (!mobile) {
    await expect.poll(selected).toEqual([root, "irs", "irs"]);
    await text(end).click();
  }
  await run(child, "indent");
  await expect(
    block(root).locator('[data-block-id="' + child + '"]'),
  ).toBeVisible();
  assert.deepEqual((await row(root)).children, [child]);
  await run(child, "outdent");
  await expect(
    block(root).locator('[data-block-id="' + child + '"]'),
  ).toHaveCount(0);
  await expect(text(child)).toBeVisible();
  assert.deepEqual((await row(root)).children, []);
  await run(child, "indent");
  await run(root, "fold");
  await expect(text(child)).toBeHidden();
  assert.equal((await row(root)).props.collapsed, true);
  await run(root, "unfold");
  await expect(text(child)).toBeVisible();
  const copy = await run(root, "duplicate");
  const duplicate = copy.blockId;
  const duplicateChild = copy.ids[1].to;
  assert.deepEqual(
    copy.ids.map((entry) => entry.from),
    [root, child],
  );
  await expect(text(duplicate)).toContainText("First 🌱");
  await expect(text(duplicateChild)).toContainText("فرزند");
  assert.deepEqual((await row(duplicate)).children, [duplicateChild]);
  assert.equal((await row(duplicateChild)).records.saved, "محتوا");
  if (!mobile) {
    await text(end).click();
    await page.keyboard.press("Control+z");
    await expect(block(duplicate)).toHaveCount(0);
    await expect(text(root)).toContainText("First 🌱");
    await page.keyboard.press("Control+y");
    await expect(text(duplicateChild)).toContainText("فرزند");
  }

  const move = async (approve) => {
    const { version } = await state(duplicate);
    await page.evaluate(
      ({ id, input }) => {
        window.blockMoveFinished = false;
        window.blockMove = capabilityFixture
          .requestAction(id, input)
          .catch((error) => ({ code: error.code, message: error.message }))
          .finally(() => (window.blockMoveFinished = true));
      },
      {
        id,
        input: {
          blockId: duplicate,
          version,
          action: "move-to-note",
          destination: target,
        },
      },
    );
    await page.waitForFunction(
      () =>
        window.blockMoveFinished ||
        document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 30000 },
    );
    if (await page.evaluate(() => window.blockMoveFinished))
      assert.fail(
        "Review unavailable " +
          JSON.stringify(await page.evaluate(() => window.blockMove)),
      );
    const dialog = page.getByRole("alertdialog", {
      name: fa
        ? "این بلوک‌ها به یادداشت دیگری منتقل شوند؟"
        : "Move these blocks to another note?",
    });
    await expect(dialog).toBeVisible();
    for (const word of [
      "یادداشت مبدا",
      "Destination",
      id,
      target,
      duplicate,
      "First 🌱",
      "فرزند",
    ])
      await expect(dialog).toContainText(word);
    const button = approve
      ? dialog.getByRole("button", {
          name: fa ? "انتقال بلوک‌ها" : "Move blocks",
          exact: true,
        })
      : dialog.locator(".ext-close");
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (approve) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    return page.evaluate(() => window.blockMove);
  };
  const originalDestination = await read(target);
  assert.deepEqual(await move(false), { status: "cancelled" });
  assert.deepEqual(await read(target), originalDestination);
  await expect(text(duplicateChild)).toBeVisible();
  const moved = await move(true);
  assert.equal(moved.status, "applied", JSON.stringify(moved));
  assert.equal(moved.docId, target);
  assert.deepEqual(
    moved.ids.map((entry) => entry.from),
    [duplicate, duplicateChild],
  );
  const movedChild = moved.ids[1].to;
  await expect(block(duplicate)).toHaveCount(0);
  await expect(text(child)).toContainText("فرزند");
  assert.equal(await row(duplicate), undefined);
  await open(target);
  await expect(text(moved.blockId)).toContainText("First 🌱", {
    timeout: 20000,
  });
  await expect(text(movedChild)).toContainText("فرزند");
  assert.deepEqual((await row(moved.blockId, target)).children, [movedChild]);
  assert.equal(
    (await row(moved.blockId, target)).textRuns[0].attributes.bold,
    true,
  );
  assert.equal((await row(movedChild, target)).records.saved, "محتوا");
  await open(id);
  await expect(text(root)).toContainText("First 🌱", { timeout: 20000 });
  await expect(block(duplicate)).toHaveCount(0);
  console.log(
    "Native conversion, outline actions, duplication and reviewed move passed",
    { mobile, fa, cloud },
  );
}
