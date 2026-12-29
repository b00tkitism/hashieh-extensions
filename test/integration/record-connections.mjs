import assert from "node:assert/strict";

export async function testRecordConnections(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const sample = await page.evaluate(() =>
    capabilityFixture.beginRecordConnections(),
  );
  if (sample.local) {
    assert.equal(sample.result, "unavailable");
    console.log("Managed service profiles unavailable on local workspaces");
    return;
  }
  const title = fa ? "بررسی حساب سرویس" : "Review service account";
  const labels = fa
    ? { link: "اتصال حساب", renew: "ذخیرهٔ مجوز جدید", revoke: "لغو اتصال" }
    : {
        link: "Link account",
        renew: "Save new authorization",
        revoke: "Revoke connection",
      };
  const review = async (mode, accept = true) => {
    await page.evaluate((mode) => {
      window.connectionDone = false;
      window.connectionResult = capabilityFixture
        .changeRecordConnection(mode)
        .catch((error) => ({ code: error.code ?? error.name }))
        .finally(() => {
          window.connectionDone = true;
        });
    }, mode);
    await page.waitForFunction(
      () =>
        window.connectionDone || document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 35000 },
    );
    if (await page.evaluate(() => window.connectionDone))
      assert.fail(
        "Missing service review " +
          JSON.stringify(await page.evaluate(() => window.connectionResult)),
      );
    const dialog = page.getByRole("alertdialog", { name: title, exact: true });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    for (const text of [
      sample.service,
      sample.account,
      sample.id,
      "sample",
      "title",
      "code",
      "amount",
    ])
      await expect(dialog).toContainText(text);
    if (mode === "restore") await expect(dialog).toContainText(sample.origin);
    await expect(dialog).not.toContainText("/events");
    const action =
      mode === "revoke"
        ? "revoke"
        : mode === "begin" && !sample.existing
          ? "link"
          : "renew";
    const button = accept
      ? dialog.getByRole("button", { name: labels[action], exact: true })
      : dialog.locator(".ext-footer .ext-button").first();
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0, { timeout: 20000 });
    return page.evaluate(() => window.connectionResult);
  };
  assert.equal(await review("begin", false), "cancelled");
  const receive = ["title", "code", "amount"];
  assert.deepEqual(await review("begin"), {
    state: "active",
    receive,
    send: [],
    origin: null,
    next: 1,
  });
  assert.deepEqual(
    await page.evaluate(() => capabilityFixture.checkRecordConnection()),
    {
      items: [],
      next: null,
      state: "active",
    },
  );
  const revoked = await review("revoke");
  assert.equal(revoked.state, "revoked");
  assert.deepEqual(await review("restore"), {
    state: "active",
    receive,
    send: ["title", "amount"],
    origin: sample.origin,
    next: 1,
  });
  console.log(
    "Synthetic service profile reviewed, revoked and renewed with explicit field scopes",
  );
}
