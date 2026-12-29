import assert from "node:assert/strict";

/** Send a trusted keyboard paste. The extension never reads the clipboard,
 * constructs a paste event, or touches a document outside the public SDK. */
export async function testClipboardTransfer(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  await page.bringToFront();
  assert(
    await page.evaluate(() => capabilityFixture.clipboardTransferSupported()),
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
  const data = await page.evaluate(() => capabilityFixture.newClipboardPages());
  const {
    id,
    target,
    targetBlock,
    destination,
    line,
    link,
    file,
    range,
    blocks,
    sourceId,
  } = data;
  if (cloud) await ready([id, target, destination]);
  const open = async (key) => {
    await page.evaluate((id) => capabilityFixture.goToNote(id), key);
    await expect
      .poll(
        () => page.evaluate(() => capabilityFixture.workspace().activeDocId),
        { timeout: 18000 },
      )
      .toBe(key);
  };
  const editor = (key) =>
    page.locator('editor-host [data-block-id="' + key + '"] rich-text').first();
  const select = async (doc, key, offset, length) => {
    await expect(editor(key)).toBeVisible({ timeout: 20000 });
    if (mobile) {
      await touch(editor(key));
      // Let the IME and the native touch handler finish positioning the caret.
      await expect.poll(() => page.evaluate(() => capabilityFixture.selection()?.id)).toBe(key);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    }
    else await editor(key).click();
    await page.evaluate(
      (args) => capabilityFixture.clipboardRange(...args),
      [doc, key, offset, length],
    );
    await expect
      .poll(() =>
        page.evaluate(() => {
          const at = capabilityFixture.selection();
          return at && [at.doc, at.id, at.offset, at.length];
        }),
      )
      .toEqual([doc, key, offset, length]);
  };
  const rows = () =>
    page.evaluate((doc) => capabilityFixture.clipboardRows(doc), destination);
  const review = async (kind, accept = true) => {
    await page.evaluate(
      ({ kind, id, target, targetBlock, link, file }) => {
        const api = capabilityFixture;
        window.nativeCopyDone = false;
        window.nativeCopyResult = (async () => {
          if (kind === "inline") {
            const current = await api.inlineState(id, link);
            return api.insertInline(id, {
              blockId: link,
              offset: current.text.length,
              version: current.version,
              object: {
                kind: "reference",
                pageId: target,
                blockId: targetBlock,
                title: "پیوند",
              },
            });
          }
          if (kind === "range") return api.copyPageRange(id);
          return api.copyPageBlocks(id, [link, file]);
        })()
          .catch((error) => ({
            code: error.code ?? error.name,
            message: error.message,
          }))
          .finally(() => (window.nativeCopyDone = true));
      },
      { kind, id, target, targetBlock, link, file },
    );
    await page.waitForFunction(
      () =>
        window.nativeCopyDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 24000 },
    );
    const result = () => page.evaluate(() => window.nativeCopyResult);
    if (await page.evaluate(() => window.nativeCopyDone))
      assert.fail(kind + " missing review " + JSON.stringify(await result()));
    const inline = kind === "inline";
    const title = inline
      ? fa
        ? "در متن درج شود؟"
        : "Insert in text?"
      : fa
        ? "این بخش کپی شود؟"
        : "Copy this selection?";
    const dialog = page.getByRole("alertdialog", { name: title });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Native copy");
    if (kind === "range") {
      await expect(dialog).toContainText("نگین");
      await expect(dialog).not.toContainText("before نگین after");
    }
    if (kind === "blocks") {
      await expect(dialog).toContainText("مقصد پیوند");
      await expect(dialog).toContainText("یادگار.txt");
      await expect(dialog).toContainText(targetBlock);
      await expect(dialog).toContainText("mailto:review@example.test");
    }
    const label = inline
      ? fa
        ? "اعمال تغییر"
        : "Apply change"
      : fa
        ? "کپی بخش انتخابی"
        : "Copy selection";
    const button = accept
      ? dialog.getByRole("button", { name: label, exact: true })
      : dialog.locator(".ext-close");
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    const outcome = await result();
    if (inline)
      assert.equal(outcome.status, "inserted", JSON.stringify(outcome));
    else assert.deepEqual(outcome, accept ? "copied" : "cancelled");
    await expect(dialog).toHaveCount(0);
  };
  await open(id);
  await expect(editor(line)).toContainText("نگین", { timeout: 22000 });
  await review("inline");
  await expect(editor(link).locator("affine-reference")).toContainText("پیوند");
  await review("blocks", false);
  await select(id, line, 7, 4);
  await review("range");
  await open(destination);
  await select(destination, range, 6, 0);
  await page.keyboard.press("Control+v");
  await expect
    .poll(async () => (await rows()).some((row) => row.text.includes("نگین")), {
      timeout: 10000,
    })
    .toBe(true);
  const pasted = (await rows()).find((row) => row.text.includes("نگین"));
  assert(!pasted.text.includes("before") && !pasted.text.includes("after"));
  assert(
    pasted.textRuns.some(
      (run) => run.insert === "نگین" && run.attributes?.bold,
    ),
  );
  // Request whole blocks by ID when only the destination is on screen.
  await review("blocks");
  await select(destination, blocks, 7, 0);
  await page.keyboard.press("Control+v");
  const attachment = async () =>
    (await rows()).find((row) => row.flavour === "affine:attachment");
  await expect
    .poll(async () => (await attachment())?.props.name, { timeout: 16000 })
    .toBe("یادگار.txt");
  const attached = await attachment();
  assert.equal(attached.props.sourceId, sourceId);
  assert.notEqual(attached.id, file);
  assert.equal(
    await page.evaluate(
      ([doc, block]) => capabilityFixture.pastedFile(doc, block),
      [destination, attached.id],
    ),
    "برگه · native transfer".repeat(2048),
  );
  const reference = (await rows()).find((row) =>
    row.text.includes("Reference"),
  );
  assert(reference && reference.id !== link);
  assert(
    reference.textRuns.some(
      (run) => run.attributes?.link === "mailto:review@example.test",
    ),
  );
  const state = await page.evaluate(
    ([doc, block]) => capabilityFixture.inlineState(doc, block),
    [destination, reference.id],
  );
  assert.deepEqual(
    state.objects.map((item) => item.object),
    [
      {
        kind: "reference",
        pageId: target,
        blockId: targetBlock,
        title: "پیوند",
      },
    ],
  );
  await expect(editor(reference.id).locator("affine-reference")).toContainText(
    "پیوند",
  );
  console.log(
    "Verified reviewed rich selection and native block paste with marks, file contents and a document reference",
    { cloud, mobile, fa },
  );
}
