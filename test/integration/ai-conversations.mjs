import assert from "node:assert/strict";

import { openSyntheticChat } from "./synthetic-chat.mjs";

export async function testAIConversations(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const timeout = 30000;
  const ws = await page.evaluate(() => capabilityFixture.workspace());
  assert(await page.evaluate(() => capabilityFixture.conversationsSupported()));
  const state = () =>
    page.evaluate(() => capabilityFixture.conversationState());
  const start = () =>
    page.evaluate(() => capabilityFixture.beginConversation());
  const done = async () => {
    await expect
      .poll(async () => !!(await state()).result, { timeout })
      .toBe(true);
    return (await state()).result;
  };
  if (ws.kind !== "cloud") {
    await start();
    assert.equal((await done()).code, "unavailable");
    return;
  }
  const chat = await openSyntheticChat(page, expect, mobile);
  const labels = fa
    ? {
        choose: "انتخاب متن گفت‌وگو",
        all: "همهٔ پیام‌های قابل مشاهده",
        review: "اشتراک‌گذاری متن گفت‌وگو",
      }
    : {
        choose: "Choose chat text",
        all: "All visible messages",
        review: "Share chat text",
      };
  const picker = page.getByRole("dialog", { name: labels.choose, exact: true });
  const review = page.getByRole("alertdialog", {
    name: labels.review,
    exact: true,
  });
  const wait = async (dialog) =>
    expect
      .poll(
        async () => {
          if (await dialog.isVisible()) return "ready";
          return (await state()).result ?? "waiting";
        },
        { timeout },
      )
      .toBe("ready");
  const press = async (button) => {
    if (mobile) return touch(button);
    await button.focus();
    await page.keyboard.press("Enter");
  };
  const choose = async (all) => {
    await start();
    await wait(picker);
    const item = all
      ? picker.getByRole("button", { name: labels.all })
      : picker.locator("button").filter({ hasText: chat.answer });
    await item.evaluate((button) => button.click());
    await expect(picker).toBeVisible();
    await press(item);
    await wait(review);
    await expect(review).toContainText(chat.answer);
    if (all) await expect(review).toContainText(chat.question);
    else await expect(review).not.toContainText(chat.question);
    await expect(review).not.toContainText("Excluded metadata");
    await expect(review).not.toContainText("Skipped context");
    await expect(review).not.toContainText(chat.sessionId);
  };
  const accept = async () => {
    const button = review.locator(".ext-accept");
    await button.evaluate((item) => item.click());
    await expect(review).toBeVisible();
    await press(button);
    return done();
  };
  const message = (role, text) => ({ role, text, keys: ["role", "text"] });
  const assistant = message("assistant", chat.answer);
  try {
    await start();
    await wait(picker);
    await page.evaluate(() => capabilityFixture.cancelConversation());
    await expect(picker).not.toBeVisible();
    assert.equal((await done()).code, "AbortError");
    await choose(true);
    await press(review.locator(".ext-footer .ext-button"));
    assert.deepEqual(await done(), { value: null });
    await choose(true);
    assert.deepEqual(await accept(), {
      value: {
        kind: "conversation",
        messages: [message("user", chat.question), assistant],
      },
    });
    await choose(false);
    assert.deepEqual(await accept(), {
      value: { kind: "message", messages: [assistant] },
    });
    await chat.close();
    const closed = { type: "closed", keys: ["type"] };
    await expect
      .poll(async () => (await state()).events, { timeout })
      .toEqual([closed]);
    await page.evaluate(() => capabilityFixture.reopenConversation());
    await expect(chat.panel).toBeInViewport({ timeout });
    await expect(
      chat.panel
        .locator("chat-message-assistant")
        .filter({ hasText: chat.answer }),
    ).toBeInViewport({ timeout });
    await expect
      .poll(async () => (await state()).events, { timeout })
      .toEqual([closed, { type: "opened", keys: ["type"] }]);
    assert.deepEqual((await state()).messages, [assistant]);
    await page.evaluate(() => capabilityFixture.disposeConversation());
    assert.equal((await state()).open, false);
  } finally {
    await page.evaluate(() => capabilityFixture.cancelConversation());
    await chat.cleanup();
  }
}
