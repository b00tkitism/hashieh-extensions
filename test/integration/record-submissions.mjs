import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function testRecordSubmissions(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const { enabled, cloud } = await page.evaluate(() =>
    capabilityFixture.submissionSupport(),
  );
  assert(enabled);
  const list = () =>
    page.evaluate(() =>
      capabilityFixture.listSubmissions().catch((error) => error.code),
    );
  if (!cloud) {
    assert.equal(await list(), "unavailable");
    assert.equal(
      await page.evaluate(() =>
        capabilityFixture
          .enableSubmissions("signed-in")
          .catch((error) => error.code),
      ),
      "unavailable",
    );
    return;
  }
  const result = () => page.evaluate(() => window.submissionResult);
  const title = fa ? "بررسی ارسال‌های بیرونی" : "Review external submissions";
  const baseline = await list();
  assert(Array.isArray(baseline));
  async function review(action, accept = true) {
    await page.evaluate((action) => {
      window.submissionDone = false;
      window.submissionResult = (
        action === "revoke"
          ? capabilityFixture.revokeSubmissions()
          : capabilityFixture.enableSubmissions(action)
      )
        .catch((error) => ({
          code: error.code ?? error.name,
          message: error.message,
        }))
        .finally(() => {
          window.submissionDone = true;
        });
    }, action);
    await page.waitForFunction(
      () =>
        window.submissionDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 45000 },
    );
    if (await page.evaluate(() => window.submissionDone))
      assert.fail(
        action + " finished before review " + JSON.stringify(await result()),
      );
    const dialog = page.getByRole("alertdialog", { name: title, exact: true });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    await expect(dialog).toContainText("sample");
    await expect(dialog).toContainText("title, amount");
    if (action !== "revoke") {
      await expect(dialog).toContainText("green");
      await expect(dialog).toContainText("reviewed");
      await expect(dialog).toContainText("code");
      if (action === "invited")
        await expect(dialog).toContainText("visitor@example.invalid");
      if (action === "anonymous")
        await expect(dialog).toContainText(
          fa
            ? "همه، حتی بازدیدکنندگان ناشناس"
            : "Anyone, including anonymous visitors",
        );
    }
    const name =
      action === "revoke"
        ? fa
          ? "لغو درگاه"
          : "Revoke endpoint"
        : fa
          ? "فعال کردن ارسال"
          : "Enable submissions";
    const button = accept
      ? dialog.getByRole("button", { name, exact: true })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0, { timeout: 25000 });
    const response = await result();
    assert(!response?.code, JSON.stringify(response));
    return response;
  }
  assert.equal(await review("invited", false), "cancelled");
  assert.deepEqual(await list(), baseline);
  const created = await review("anonymous");
  assert(created.endpoint && created.version && created.active);
  assert.equal(created.accepted, 0);
  assert.equal(created.audience, "anonymous");
  assert.deepEqual(
    (await list()).find((item) => item.endpoint === created.endpoint),
    created,
  );
  const isolated = "http://127.0.0.1:28734";
  const localHTTP =
    new URL(page.url()).origin === isolated && page.request?.post;
  const fields = { title: "Submission " + randomUUID(), amount: 42 };
  const payload = {
    endpoint: created.endpoint,
    deliveryId: randomUUID(),
    fields,
  };
  async function send(data, accepted) {
    assert.equal(new URL(page.url()).origin, isolated);
    const response = await page.request.post(
      isolated + "/api/extension-submissions",
      { data, maxRedirects: 0, failOnStatusCode: false },
    );
    try {
      assert.equal(response.status(), accepted ? 202 : 400);
      assert.deepEqual(await response.json(), { accepted });
    } finally {
      await response.dispose();
    }
  }
  try {
    if (localHTTP) {
      await send({ ...payload, fields: { ...fields, reviewed: true } }, false);
      await send(payload, true);
      await send(payload, true);
      await send({ ...payload, fields: { ...fields, amount: 9 } }, false);
      const rows = await page.evaluate(
        (title) => capabilityFixture.submittedRecordValues(title),
        fields.title,
      );
      assert.equal(rows.length, 1);
      assert.deepEqual(rows[0], {
        ...fields,
        reviewed: false,
        color: "green",
        code: rows[0].code,
      });
      assert(rows[0].code);
      assert.equal(
        (await list()).find((item) => item.endpoint === created.endpoint)
          .accepted,
        1,
      );
    }
    assert.equal(await review("revoke", false), "cancelled");
  } finally {
    assert.equal(await review("revoke"), "revoked");
  }
  assert.deepEqual(await list(), baseline);
  if (localHTTP) await send(payload, false);
}
