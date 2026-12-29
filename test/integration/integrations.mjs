import assert from "node:assert/strict";

const timeout = 30000;
const provider = /^https?:\/\/(?:[^/]+\.)?readwise\.io\//i;
let run = 0;
const sample = "Readwise مورد آزمایشی **plain**";
const note = "Selected plain note";
async function syntheticReadwise(page, expect, fa, status, setup) {
  // Desktop web and Electron can use the same test workspace. Derive
  // every synthetic identifier from a single per-review-run key.
  const key = [process.pid, Date.now(), ++run].join("-");
  const title = "Synthetic Readwise Review " + key;
  const highlight = {
    id: "sample-" + key,
    book_id: "book-" + key,
    text: sample,
    note,
    readwise_url: "https://readwise.io/open/sample-" + key,
    is_deleted: false,
    tags: [],
    updated_at: "2026-03-08T05:00:00Z",
    highlighted_at: "2026-03-08T05:00:00Z",
    created_at: "2026-03-08T05:00:00Z",
    url: null,
    color: "yellow",
    location: 1,
    location_type: "page",
    end_location: null,
    external_id: "external-" + key,
    is_discard: false,
    is_favorite: false,
  };

  console.log(
    "Checking native Readwise settings and import using a synthetic provider",
  );
  const modal = page.getByTestId("setting-modal");
  const button = (parent, name) =>
    parent.getByRole("button", { name, exact: true });
  const connect = fa ? "اتصال" : "Connect";
  const disconnect = fa ? "قطع" : "Disconnect";
  const show = async () => {
    assert.deepEqual(await setup(), { status: "opened" });
    const heading = modal.getByRole("heading", {
      level: 1,
      name: "Readwise",
      exact: true,
    });
    await expect(heading).toBeVisible({ timeout });
    await expect(heading).toBeInViewport();
  };
  const dismiss = async () => {
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0, { timeout });
  };
  const open = async (approve) => {
    await page.evaluate(() => {
      window.qaReadwise.done = false;
      window.qaReadwise.result = capabilityFixture
        .syncIntegration("readwise")
        .catch((error) => ({ code: error.code ?? error.name }))
        .finally(() => {
          window.qaReadwise.done = true;
        });
    });
    await page.waitForFunction(
      () =>
        window.qaReadwise.done ||
        document.querySelector('[role="alertdialog"]'),
      null,
      { timeout },
    );
    if (await page.evaluate(() => window.qaReadwise.done))
      assert.fail(
        "Missing import confirmation " + JSON.stringify(await result()),
      );
    const confirmation = page.getByRole("alertdialog", {
      name: fa
        ? "درون‌ریزی از Readwise را بررسی می‌کنید؟"
        : "Review a Readwise import?",
    });
    await expect(confirmation).toBeVisible({ timeout });
    if (approve) {
      await button(
        confirmation,
        fa ? "باز کردن بازبینی Readwise" : "Open Readwise review",
      ).press("Enter");
    } else await page.keyboard.press("Escape");
    await expect(confirmation).toHaveCount(0, { timeout });
  };
  const review = page.getByRole("dialog").filter({
    has: page.getByRole("heading", {
      name: fa
        ? "نکات برجسته‌ای که این بار وارد می‌شود"
        : "Highlights to be imported this time",
      exact: true,
    }),
  });
  const result = () => page.evaluate(() => window.qaReadwise.result);
  const calls = () => page.evaluate(() => window.qaReadwise.calls);
  const imported = () =>
    page.evaluate(async (title) => {
      let count = 0,
        after;
      do {
        const current = await capabilityFixture.catalog({
          limit: 100,
          waitMs: 8000,
          after,
        });
        if (current.status !== "ready") return null;
        count += current.items.filter((row) => row.title === title).length;
        after = current.nextAfter;
      } while (after);
      return count;
    }, title);
  const blockExternal = (route) => route.abort();
  await page.route(provider, blockExternal);
  try {
    await page.evaluate(
      ({ title, highlight }) => {
        const original = globalThis.fetch;
        window.qaReadwise = { original, calls: [] };
        window.fetch = async (input, init) => {
          const url = new URL(
            input instanceof Request ? input.url : input,
            location.href,
          );
          if (!/(^|\.)readwise\.io$/i.test(url.hostname))
            return original.call(window, input, init);
          window.qaReadwise.calls.push(url.pathname);
          if (url.pathname === "/api/v2/auth/")
            return new Response(null, { status: 204 });
          if (url.pathname !== "/api/v2/export/")
            throw Error("Unexpected provider operation");
          return new Response(
            JSON.stringify({
              count: 1,
              nextPageCursor: null,
              results: [
                {
                  user_book_id: highlight.book_id,
                  title,
                  author: "Sample",
                  is_deleted: false,
                  highlights: [
                    highlight,
                    {
                      ...highlight,
                      id: highlight.id + "-omitted",
                      is_deleted: true,
                      text: "Do not import",
                    },
                  ],
                },
              ],
            }),
            { headers: { "Content-Type": "application/json" } },
          );
        };
      },
      { title, highlight },
    );
    await show();
    await button(modal, connect).press("Enter");
    const input = page.getByPlaceholder(
      fa
        ? "توکن دسترسی خود را اینجا وارد کنید"
        : "Paste your access token here",
    );
    await input.fill("synthetic-noncredential-" + key);
    await button(
      page.getByRole("dialog").filter({ has: input }),
      connect,
    ).press("Enter");
    await expect(input).toHaveCount(0, { timeout });
    await expect(button(modal, disconnect)).toBeVisible({ timeout });
    await dismiss();
    assert.deepEqual(await status("readwise"), {
      service: "readwise",
      connection: "configured",
      settings: true,
      sync: "review",
    });
    await open(false);
    assert.equal(await result(), "cancelled");
    assert.deepEqual(await calls(), ["/api/v2/auth/"]);
    await open(true);
    await expect(review).toBeVisible({ timeout });
    await expect(review).toContainText(sample, { timeout });
    await expect(review).not.toContainText("Do not import");
    await expect(review).toContainText(note);
    const choice = review.getByRole("checkbox", { name: sample, exact: true });
    await expect(choice).toBeChecked();
    await choice.press("Space");
    await expect(choice).not.toBeChecked();
    await expect(button(review, fa ? "تأیید" : "Confirm")).toBeDisabled();
    assert.equal(await page.evaluate(() => window.qaReadwise.done), false);
    await button(review, fa ? "لغو" : "Cancel").press("Enter");
    assert.equal(await result(), "cancelled");
    await expect(review).toHaveCount(0, { timeout });
    await expect.poll(imported, { timeout }).toBe(0);
    await open(true);
    await expect(review).toContainText(sample, { timeout });
    const submit = button(review, fa ? "تأیید" : "Confirm");
    await expect(submit).toBeEnabled({ timeout });
    await submit.press("Enter");
    await page.waitForFunction(() => window.qaReadwise.done, null, { timeout });
    assert.equal(await result(), "completed");
    await expect(review).toHaveCount(0, { timeout });
    await expect.poll(imported, { timeout }).toBe(1);
    assert.deepEqual(await calls(), [
      "/api/v2/auth/",
      "/api/v2/export/",
      "/api/v2/export/",
    ]);
    await show();
    await button(modal, disconnect).press("Enter");
    await button(page, fa ? "نگهداری" : "Keep").press("Enter");
    await expect(button(modal, connect)).toBeVisible({ timeout });
    await dismiss();
    assert.equal((await status("readwise")).connection, "disconnected");
  } finally {
    await page.evaluate(() => {
      if (window.qaReadwise) window.fetch = window.qaReadwise.original;
      delete window.qaReadwise;
    });
    await page.unroute(provider, blockExternal);
  }
}

export async function testIntegrations(page, expect, mobile, fa) {
  assert(await page.evaluate(() => capabilityFixture.integrationsSupported()));
  const workspace = await page.evaluate(() => capabilityFixture.workspace());
  const cloud = workspace.kind === "cloud";
  const status = (service) =>
    page.evaluate(
      (service) =>
        capabilityFixture
          .integrationStatus(service)
          .catch((error) => ({ code: error.code })),
      service,
    );
  const setup = () =>
    page.evaluate(() =>
      capabilityFixture
        .openIntegration("readwise")
        .catch((error) => ({ code: error.code })),
    );
  const sync = (service) =>
    page.evaluate(
      (service) =>
        capabilityFixture
          .syncIntegration(service)
          .catch((error) => ({ code: error.code })),
      service,
    );
  if (cloud)
    await expect
      .poll(() => page.evaluate(() => capabilityFixture.containsNotes([])), {
        timeout,
      })
      .toBe(true);
  console.log("Checking native integration status on a fresh workspace");
  const disconnected = (service) => ({
    service,
    connection: "disconnected",
    settings: !mobile,
    sync: "unavailable",
  });
  const unavailable = { code: "unavailable" };
  assert.deepEqual(
    await status("calendar"),
    cloud ? disconnected("calendar") : unavailable,
  );
  assert.deepEqual(await status("readwise"), disconnected("readwise"));
  assert.deepEqual(await sync("calendar"), unavailable);
  assert.deepEqual(await sync("readwise"), unavailable);
  if (mobile) {
    assert.deepEqual(await setup(), unavailable);
    await expect(page.getByTestId("setting-modal")).toHaveCount(0);
    return;
  }
  await syntheticReadwise(page, expect, fa, status, setup);
}
