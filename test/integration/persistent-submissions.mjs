import assert from "node:assert/strict";

export async function testPersistentSubmissions(
  page,
  expect,
  mobile,
  fa,
  touch = (button) => button.tap(),
) {
  const audit = () =>
    page.evaluate(() => capabilityFixture.auditPersistentSubmission().catch((e) => e.code));
  if (!(await page.evaluate(() => capabilityFixture.workspace().kind === "cloud"))) {
    assert.equal(await audit(), "unavailable");
    assert.equal(
      await page.evaluate(() =>
        capabilityFixture.managePersistentSubmission("enable").catch((e) => e.code),
      ),
      "unavailable",
    );
    return;
  }
  // Prove both the host and the connected service know the new contract
  // before requesting a management decision.
  assert.ok(Array.isArray(await audit()));
  async function press(element) {
    await element.scrollIntoViewIfNeeded();
    if (mobile) await touch(element);
    else await element.press("Enter");
  }
  async function review(action, approve = true) {
    await page.evaluate((action) => {
      window.persistentComplete = false;
      window.persistentAttempt = capabilityFixture
        .managePersistentSubmission(action)
        .catch((e) => ({
          code: e.code ?? e.name,
          stage: e.message === "Submission endpoint unavailable" ? "server"
            : e.message?.startsWith("Select writable submission fields") ? "schema"
            : e.message?.includes("persistent") ? "unsupported"
            : e.message === "The server request failed" ? "transport" : "client",
        }))
        .finally(() => {
          window.persistentComplete = true;
        });
    }, action);
    const dialog = page.getByRole("alertdialog", {
      name: fa ? "بررسی ارسال‌های بیرونی" : "Review external submissions",
      exact: true,
    });
    await page.waitForFunction(
      () => window.persistentComplete || document.querySelector('[role="alertdialog"]'),
    );
    if (await page.evaluate(() => window.persistentComplete)) {
      const code = await page.evaluate(async () => {
        const value = await window.persistentAttempt;
        return [value?.stage, value?.code].filter(Boolean).join(" ");
      });
      assert.fail(action + " ended before review (" + (code || "unknown") + ")");
    }
    await expect(dialog).toContainText("title, amount", { timeout: 20000 });
    const reveal = dialog.locator("[data-reveal-credential]");
    const confirm = dialog.locator(".ext-footer .ext-accept");
    if (["enable", "renew", "rotate"].includes(action)) {
      await expect(confirm).toBeDisabled();
      await reveal.evaluate((el) => el.click());
      await expect(confirm).toBeDisabled();
      await press(reveal);
      await expect(reveal).toHaveCount(0);
      await expect(confirm).toBeEnabled();
      // Verify isolation without reading an actual credential into test output.
      assert.ok(
        await dialog.evaluate(
          (el) => !el.querySelector("input") && !/[a-f0-9]{64}/.test(el.textContent),
        ),
      );
    } else {
      await expect(reveal).toHaveCount(0);
    }
    await press(approve ? confirm : dialog.locator(".ext-footer .ext-button").first());
    await expect(dialog).toHaveCount(0);
    const response = await page.evaluate(() => window.persistentAttempt);
    if (!approve) {
      assert.equal(response, "cancelled");
      return;
    }
    if (action === "revoke") {
      assert.equal(response, "revoked");
      return;
    }
    assert.deepEqual(response, {
      persistent: true,
      stable: true,
      revised: true,
      exposed: false,
      active: action !== "suspend",
      suspended: action === "suspend",
    });
  }
  await review("enable", false);
  await review("enable");
  await review("rotate", false);
  await review("rotate");
  await review("suspend");
  await review("renew");
  await review("revoke");
  assert.deepEqual(
    await audit(),
    ["revoke", "renew", "suspend", "rotate", "enable"].map((action) => ({
      action,
      byYou: true,
      accepted: 0,
      timed: true,
    })),
  );
  console.log(
    "persistent submissions · one-time review, rotation, suspension, renewal and revocation",
  );
}
