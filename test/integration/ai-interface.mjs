import assert from "node:assert/strict";

import { openSyntheticChat } from "./synthetic-chat.mjs";

export async function testAIInterface(page, expect, mobile, fa, touch = (element) => element.tap()) {
  const timeout = 30000;
  assert(await page.evaluate(() => capabilityFixture.aiInterfaceSupported()));
  const start = () => page.evaluate(() => capabilityFixture.startAIInterface());
  const stop = () => page.evaluate(() => capabilityFixture.stopAIInterface());
  const calls = () => page.evaluate(() => capabilityFixture.aiInterfaceCalls());
  const workspace = await page.evaluate(() => capabilityFixture.workspace());
  if (workspace.kind !== "cloud") {
    console.log(
      "Checking local chat registration without a signed-in chat surface",
    );
    assert.equal(await start(), 3);
    assert.deepEqual(await calls(), []);
    await stop();
    return;
  }
  console.log(
    "Checking chat extensions in the native composer using a synthetic history without generation",
  );
  const chat = await openSyntheticChat(page, expect, mobile);
  try {
    const open = fa ? "افزونه‌های گفت‌وگو" : "Chat extensions";
    const button = (container, name) =>
      container.getByRole("button", { name, exact: true });
    const activate = async (control) => {
      await expect(control).toBeVisible({ timeout });
      await expect(control).toBeEnabled({ timeout });
      await control.scrollIntoViewIfNeeded();
      if (mobile) await touch(control);
      else await control.press("Enter");
    };
    const composer = chat.panel.getByTestId("chat-panel-input");
    const launch = button(chat.panel, open);
    const picker = page.getByRole("dialog", { name: open, exact: true });
    const panelFor = (name) => page.getByRole("dialog", { name, exact: true });
    const pick = async (title) => {
      await activate(launch);
      await expect(picker).toBeVisible({ timeout });
      await activate(button(picker, title));
      const preview = panelFor(title);
      await expect(preview).toBeVisible({ timeout });
      return preview;
    };
    const dismiss = async (current) => {
      if (mobile) await activate(current.locator(".ext-close"));
      else await page.keyboard.press("Escape");
      await expect(current).toHaveCount(0, { timeout });
    };
    const rows = () =>
      page.evaluate(
        (id) => capabilityFixture.aiInterfaceBlocks(id),
        chat.docId,
      );
    await expect(launch).toHaveCount(0, { timeout });
    assert.equal(await start(), 3);
    await expect(launch).toBeVisible({ timeout });
    await composer.fill("Preserve this draft");
    await activate(launch);
    await expect(picker).toBeVisible({ timeout });
    assert.deepEqual(await calls(), []);
    await dismiss(picker);
    const source = "Source · زمینه",
      action = "Prompt · دستور",
      artifact = "Artifact · خروجی";
    const declined = await pick(action);
    await expect(declined).toContainText("Explain the highlights · نکته‌ها");
    await dismiss(declined);
    await expect(composer).toHaveValue("Preserve this draft");
    const prompt = await pick(action);
    await activate(button(prompt, fa ? "افزودن به پیش‌نویس" : "Add to draft"));
    await expect(prompt).toHaveCount(0, { timeout });
    await expect(composer).toHaveValue(
      "Preserve this draft\n\nExplain the highlights · نکته‌ها",
    );
    const quote = await pick(source);
    await expect(quote).toContainText("Release notes · یادداشت");
    await activate(
      button(quote, fa ? "افزودن به متن نقل‌شده" : "Add to quoted context"),
    );
    await expect(quote).toHaveCount(0, { timeout });
    await expect(chat.panel.getByTestId("chat-selection-quote")).toContainText(
      source,
      { timeout },
    );
    await activate(
      button(chat.panel, fa ? "نمایش کل متن نقل‌شده" : "Show all quoted text"),
    );
    await expect(chat.panel.getByTestId("chat-selection-quote")).toContainText(
      "Release notes · یادداشت",
    );
    await activate(
      button(chat.panel, fa ? "جمع کردن متن نقل‌شده" : "Collapse quoted text"),
    );
    const title = "Release outline · طرح";
    const review = panelFor(fa ? "بازبینی تغییرات" : "Review changes");
    const inspect = async () => {
      const item = await pick(artifact);
      await expect(item).toContainText(title);
      await expect(item).toContainText("<strong>literal</strong>");
      await expect(item.locator("strong")).toHaveCount(0);
      await activate(
        button(item, fa ? "بررسی پیش از درج" : "Review insertion"),
      );
      await expect(review).toBeVisible({ timeout });
      await expect(review).toContainText(title);
    };
    const before = await rows();
    await inspect();
    assert.deepEqual(await rows(), before);
    await activate(
      button(review, fa ? "هیچ چیزی تغییر نکند" : "Do not change anything"),
    );
    await expect(review).toHaveCount(0, { timeout });
    assert.deepEqual(await rows(), before);
    await inspect();
    await activate(button(review, fa ? "اعمال تغییرات" : "Apply changes"));
    const undo = button(review, fa ? "واگرد تغییرات" : "Undo changes");
    await expect(undo).toBeVisible({ timeout });
    await expect
      .poll(rows, { timeout })
      .toEqual(
        expect.arrayContaining([
          ...before,
          { flavour: "affine:paragraph", text: title },
          { flavour: "affine:paragraph", text: "<strong>literal</strong>" },
          { flavour: "affine:code", text: "x + 1" },
        ]),
      );
    await activate(undo);
    await expect.poll(rows, { timeout }).toEqual(before);
    await dismiss(review);
    await expect(composer).toHaveValue(
      "Preserve this draft\n\nExplain the highlights · نکته‌ها",
    );
    assert.deepEqual(await calls(), [
      "action",
      "action",
      "context",
      "artifact",
      "artifact",
    ]);
    await stop();
    await expect(launch).toHaveCount(0, { timeout });
  } finally {
    await stop();
    await chat.cleanup();
  }
}
