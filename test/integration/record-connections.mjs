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
  if (typeof page.serviceEvent === "function") {
    const offer = await page.evaluate(() =>
      capabilityFixture.beginServiceSync(),
    );
    const open = async (method, heading, values, button) => {
      await page.evaluate((method) => {
        window.syncDecisionDone = false;
        window.syncDecision = capabilityFixture[method]()
          .catch((error) => ({ code: error.code ?? error.name }))
          .finally(() => {
            window.syncDecisionDone = true;
          });
      }, method);
      await page.waitForFunction(
        () =>
          window.syncDecisionDone ||
          document.querySelector('[role="alertdialog"]'),
        null,
        { timeout: 35000 },
      );
      if (await page.evaluate(() => window.syncDecisionDone))
        assert.fail(
          "Review unavailable " +
            JSON.stringify(await page.evaluate(() => window.syncDecision)),
        );
      const dialog = page.getByRole("alertdialog", {
        name: heading,
        exact: true,
      });
      await expect(dialog).toBeVisible();
      for (const value of values) await expect(dialog).toContainText(value);
      const confirm = button
        ? dialog.getByRole("button", { name: button, exact: true })
        : dialog.locator(".ext-footer .ext-button").first();
      await confirm.scrollIntoViewIfNeeded();
      if (mobile) await touch(confirm);
      else await confirm.press("Enter");
      await expect(dialog).toHaveCount(0, { timeout: 20000 });
      return page.evaluate(() => window.syncDecision);
    };
    const sync = await open(
      "connectServiceSync",
      title,
      [
        "Synthetic revision service",
        offer.id,
        fa ? "تغییرات ورودی" : "Incoming changes",
        fa ? "تغییرات خروجی" : "Outgoing changes",
      ],
      offer.existing ? labels.renew : labels.link,
    );
    assert.equal(sync.id, offer.id);
    const send = (eventId, action, sequence, revision, values) =>
      page.serviceEvent(sync.id, sync.revision, {
        eventId,
        sequence,
        binding: { action, externalId: sync.external, revision },
        values,
      });
    const read = (edit = false) =>
      page.evaluate((edit) => capabilityFixture.checkServiceSync(edit), edit);
    assert.equal(
      await send(sync.first, "create", sync.next, 1, {
        title: "Original",
        code: sync.external,
        amount: 6,
      }),
      200,
    );
    assert.deepEqual(await read(true), {
      state: "current",
      revision: 1,
      title: "Original",
    });
    assert.equal(
      await send(sync.second, "update", sync.next + 1, 2, {
        title: "Service edit",
      }),
      409,
    );
    const conflict = { state: "conflict", revision: 1, title: "Local edit" };
    assert.deepEqual(await read(), conflict);
    const decide = (approve) =>
      open(
        "acceptServiceChange",
        fa ? "رفع تعارض همگام‌سازی" : "Resolve synchronization conflict",
        [
          "Synthetic revision service",
          sync.external,
          "Local edit",
          "Service edit",
        ],
        approve ? (fa ? "اعمال تغییر سرویس" : "Apply service change") : null,
      );
    assert.equal(await decide(false), "cancelled");
    assert.deepEqual(await read(), conflict);
    assert.equal(await decide(true), "reconciled");
    assert.deepEqual(await read(), {
      state: "current",
      revision: 2,
      title: "Service edit",
    });
    console.log(
      "Reviewed simultaneous edits, retained local edit on cancellation, applied authenticated service change",
    );
  }
  console.log(
    "Synthetic service profile reviewed, revoked and renewed with explicit field scopes",
  );
}
