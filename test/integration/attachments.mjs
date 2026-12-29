import assert from "node:assert/strict";

// A 96 × 64 indexed PNG with a gold diamond on a green background.
const picture =
  "iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAMAAADS6oI8AAAABlBMVEUUmpz2xGLsY4WzAAAAtUlEQVR4nO3YSRbEIAwD0ej+l86+M2Hw3/RDB6haJIDl49jZ+b9E82MNiTUk1pBYQ2INiTUk1pDfaH6z4YbfarjlNxoe+G2GR36T4YXfYnjlNxg++MuGT/6iYYC/ZBjiLxgG+dOGYf6kocCfMpT4E4Yiv2wo872hyPffwP9F/hz4k+zvIn+b+vfAv2j+TfZThZ+L/GTnZ1M/Xft+4BuO72i+Zfqe7Ju+31X4bYvfF/mN187ONSfBXwUWd3vT7gAAAABJRU5ErkJggg==";

function onePage() {
  const commands = "0.1 0.6 0.6 rg 40 60 160 85 re f\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 200] /Contents 4 0 R /Resources << >> >>",
    `<< /Length ${commands.length} >>\nstream\n${commands}endstream`,
  ];
  let pdf = "%PDF-1.4\n";
  let table = "xref\n0 5\n0000000000 65535 f \n";
  for (const [index, object] of objects.entries()) {
    table += String(pdf.length).padStart(10, "0") + " 00000 n \n";
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  return (
    pdf +
    table +
    `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`
  );
}

export async function testAttachments(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  assert(
    await page.evaluate(() => capabilityFixture.nativeAttachmentsSupported()),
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
  const data = await page.evaluate(
    ([picture, pdf]) => capabilityFixture.newAttachmentPage(picture, pdf),
    [picture, onePage()],
  );
  const { id, other, picture: image, text, report } = data;
  if (cloud) await ready([id, other]);
  const activate = async (target) => {
    await expect(target).toBeVisible({ timeout: 20000 });
    if (mobile) await touch(target);
    else await target.press("Enter");
  };
  const pageBlock = (key) =>
    page.locator('editor-host [data-block-id="' + key + '"]').first();
  const go = async (key) => {
    await page.evaluate((key) => capabilityFixture.goToNote(key), key);
    await expect
      .poll(
        () => page.evaluate(() => capabilityFixture.workspace().activeDocId),
        { timeout: 20000 },
      )
      .toBe(key);
  };
  const info = (blockId) =>
    page.evaluate(
      (args) => capabilityFixture.attachmentInfo(...args),
      [id, blockId],
    );
  const open = (blockId, expectedVersion) =>
    page.evaluate(
      (args) =>
        capabilityFixture
          .openAttachment(...args)
          .catch((error) => ({ code: error.code, message: error.message })),
      [id, blockId, expectedVersion],
    );
  const reveal = (blockId) =>
    page.evaluate(
      (args) => capabilityFixture.revealAttachment(...args),
      [id, blockId],
    );
  const events = () =>
    page.evaluate(() => capabilityFixture.attachmentEvents());
  const config = await page.evaluate(() =>
    capabilityFixture.startAttachmentActions(),
  );
  assert.equal(config.id, "describe-file");
  assert.deepEqual(config.kinds, ["image", "pdf", "file"]);
  assert.equal(config.title, fa ? "مشخصات پرونده" : "Inspect file");
  let count = 0;
  const received = async (key) => {
    await expect
      .poll(async () => (await events()).length, { timeout: 15000 })
      .toBe(++count);
    const target = (await events()).at(-1);
    assert.equal(target.blockId, key);
    assert.equal(target.docId, id);
    assert(!("sourceId" in target || "url" in target || "path" in target));
  };
  const choose = async (button, key) => {
    await expect(button).toHaveAttribute(
      "aria-label",
      fa ? "کنش‌های پیوست" : "Attachment actions",
    );
    await activate(button);
    const action = page
      .locator(
        '[data-testid^="plugin-menu-attachment:"][data-testid$=":describe-file"]:visible',
      )
      .first();
    await expect(action).toContainText(config.title);
    await activate(action);
    await received(key);
  };
  const plain = await info(text);
  assert.equal(plain.viewer, "none");
  assert.equal(plain.name, "روایت.txt");
  assert.equal((await open(text, plain.version)).code, "unavailable");
  assert.equal((await open(report, plain.version)).code, "stale");
  assert.deepEqual(await events(), []);
  await go(other);
  const imageInfo = await info(image);
  assert.equal(imageInfo.kind, "image");
  assert.equal(imageInfo.caption, "لوزی طلایی");
  const initial = await open(image, imageInfo.version);
  assert.equal(initial.viewer, "image", JSON.stringify(initial));
  const preview = page.getByTestId("image-preview-modal");
  await expect(preview).toBeVisible();
  await expect
    .poll(
      () =>
        preview
          .locator("img")
          .first()
          .evaluate((element) => element.naturalWidth),
      { timeout: 18000 },
    )
    .toBe(96);
  const imageMenu = page.getByTestId("image-attachment-actions");
  const pictureElement = preview.locator("img").first();
  await expect(pictureElement).toHaveAttribute("alt", "لوزی طلایی");
  for (const id of [
    "delete-button",
    "download-button",
    "copy-to-clipboard-button",
  ])
    await expect(preview.getByTestId(id)).toHaveCount(0);
  const next = preview.getByTestId("next-image-button");
  await expect(next).toBeEnabled();
  await activate(next);
  await expect(pictureElement).toHaveAttribute("alt", "Second image");
  await expect(preview.getByTestId("delete-button")).toHaveCount(0);
  const reopened = await open(image);
  assert.equal(reopened.viewer, "image", JSON.stringify(reopened));
  await expect(pictureElement).toHaveAttribute("alt", "لوزی طلایی");
  await choose(imageMenu, image);
  await reveal(image);
  await expect(preview).toBeHidden({ timeout: 16000 });
  await expect(pageBlock(image)).toBeInViewport({ timeout: 16000 });
  const result = await open(report);
  assert.equal(result.viewer, "pdf", JSON.stringify(result));
  const toolbar = page.getByTestId("attachment-actions");
  await choose(toolbar, report);
  await reveal(text);
  await expect(toolbar).toBeHidden({ timeout: 16000 });
  await expect(pageBlock(text)).toBeInViewport({ timeout: 16000 });
  if (!mobile) {
    await pageBlock(text).click();
    await page
      .locator('editor-menu-button[aria-label="More menu"]:visible')
      .last()
      .click();
    const item = page
      .locator('editor-menu-action[aria-label="' + config.title + '"]:visible')
      .first();
    await expect(item).toBeVisible({ timeout: 10000 });
    await item.click();
    await received(text);
    await page.keyboard.press("Escape");
  }
  await page.evaluate(() => capabilityFixture.stopAttachmentActions());
  const again = await open(image);
  assert.equal(again.viewer, "image", JSON.stringify(again));
  await expect(preview).toBeVisible();
  await expect(imageMenu).toHaveCount(0);
  await reveal(image);
  await expect(preview).toBeHidden({ timeout: 16000 });
  assert.equal((await events()).length, count);
  await go(other);
  console.log("Verified native attachment actions", {
    mobile,
    fa,
    cloud,
    count,
  });
}
