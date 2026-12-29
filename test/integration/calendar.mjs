import assert from "node:assert/strict";

const listQuery = "workspaceCalendarSubscriptions";
const eventsQuery = "workspaceCalendarAvailability";
const timeout = 30000;
const graphql = /\/graphql(?:[?#]|$)/;
const start = "2026-03-08T05:00:00.000Z";
const end = "2026-03-09T04:00:00.000Z";
const sampleId = (i) =>
  "00000000-0000-4000-8000-" + String(i).padStart(12, "0");

async function syntheticAvailability(
  page,
  expect,
  workspaceId,
  actor,
  read,
  events,
) {
  console.log(
    "Checking calendar availability with synthetic subscriptions and times only",
  );
  const calls = [];
  const book = sampleId(1),
    off = sampleId(2),
    second = sampleId(3);
  const subscriptions = [
    {
      id: book,
      accountId: "fake",
      enabled: true,
      displayName: "کار",
      timezone: "America/New_York",
    },
    {
      id: off,
      accountId: "fake",
      enabled: false,
      displayName: "Hidden",
      timezone: "UTC",
    },
    {
      id: second,
      accountId: "fake",
      enabled: true,
      displayName: "Home",
      timezone: "Asia/Tehran",
    },
  ];
  const group = {
    id: "sample",
    workspaceId,
    enabled: true,
    items: subscriptions.map(({ id }) => ({
      subscriptionId: id,
      enabled: true,
    })),
  };
  const items = subscriptions.map(({ id }, index) => ({
    id: sampleId(index + 10),
    subscriptionId: id,
    status: "confirmed",
    allDay: true,
    startAtUtc: start,
    endAtUtc: end,
    originalTimezone: null,
  }));
  const route = async (route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.fallback();
    const op = req.headers()["x-operation-name"];
    if (op !== listQuery && op !== eventsQuery) return route.fallback();
    const { variables, query } = req.postDataJSON();
    calls.push({ op, variables, query });
    const data = {
      currentUser: {
        id: actor,
        ...(op === listQuery && {
          calendarAccounts: [
            { id: "fake", status: "active", calendars: subscriptions },
          ],
        }),
      },
      workspace: {
        id: workspaceId,
        calendars: [{ ...group, ...(op === eventsQuery && { events: items }) }],
      },
    };
    return route.fulfill({
      headers: {
        "access-control-allow-origin":
          req.headers().origin ?? new URL(page.url()).origin,
        "access-control-allow-credentials": "true",
      },
      json: { data },
    });
  };
  await page.route(graphql, route);
  try {
    const first = await read();
    assert.deepEqual(first.items, [
      { id: book, name: "کار", timeZone: "America/New_York" },
    ]);
    assert(first.cursor);
    const next = await read(first.cursor);
    assert.deepEqual(next.items, [
      { id: second, name: "Home", timeZone: "Asia/Tehran" },
    ]);
    assert.equal(next.cursor, undefined);
    const sample = await events(book);
    assert.deepEqual(sample.items, [
      {
        id: sampleId(10),
        calendarId: book,
        startAt: Date.parse(start),
        endAt: Date.parse(end),
        allDay: true,
        timeZone: "America/New_York",
        visibility: "busy",
      },
    ]);
    assert.equal(sample.cursor, undefined);
    assert.deepEqual(await events(off), { code: "permission_denied" });
    const whole = await events();
    assert(whole.cursor);
    assert.deepEqual(
      (await events(undefined, whole.cursor)).items.map(
        (item) => item.calendarId,
      ),
      [second],
    );
    items[0].endAtUtc = "2026-03-09T03:00:00.000Z";
    assert.deepEqual(await events(undefined, whole.cursor), { code: "stale" });
    const requests = calls.filter(({ op }) => op === eventsQuery);
    expect(requests.length).toBeGreaterThanOrEqual(4);
    for (const request of requests) {
      assert.deepEqual(request.variables, {
        workspaceId,
        from: start,
        to: end,
      });
      assert.doesNotMatch(
        request.query,
        /\b(?:title|description|location|externalEventId)\b/,
      );
    }
  } finally {
    await page.unroute(graphql, route);
  }
}

export async function testCalendar(page, expect, mobile, fa) {
  assert(await page.evaluate(() => capabilityFixture.calendarSupported()));
  const workspace = await page.evaluate(() => capabilityFixture.workspace());
  const cloud = workspace.kind === "cloud";
  const read = (cursor) =>
    page.evaluate(
      (cursor) =>
        capabilityFixture
          .listCalendars(cursor)
          .catch((e) => ({ code: e.code })),
      cursor,
    );
  const events = (id, cursor) =>
    page.evaluate(
      ({ id, cursor }) =>
        capabilityFixture
          .calendarEvents(id, cursor)
          .catch((e) => ({ code: e.code })),
      { id, cursor },
    );
  const setup = () =>
    page.evaluate(() =>
      capabilityFixture.openCalendarSettings().catch((e) => ({ code: e.code })),
    );
  const changes = () =>
    page.evaluate(() => capabilityFixture.calendarChanges());
  const observe = () =>
    page.evaluate(() => {
      try {
        capabilityFixture.watchCalendar();
        return "ok";
      } catch (error) {
        return error.code;
      }
    });
  const modal = page.getByTestId("setting-modal");
  if (!cloud) {
    console.log("Checking unavailable calendar on real local workspace");
    assert.deepEqual(await read(), { code: "unavailable" });
    assert.deepEqual(await events(), { code: "unavailable" });
    assert.equal(await observe(), "unavailable");
    assert.deepEqual(await setup(), { code: "unavailable" });
    return;
  }
  console.log(
    "Checking real calendar reads and setup on empty cloud workspace",
  );
  await expect
    .poll(() => page.evaluate(() => capabilityFixture.containsNotes([])), {
      timeout,
    })
    .toBe(true);
  const [response, books] = await Promise.all([
    page.waitForResponse(
      (r) =>
        graphql.test(r.url()) &&
        r.request().headers()["x-operation-name"] === listQuery,
      { timeout },
    ),
    read(),
  ]);
  assert.deepEqual(books, { items: [] });
  const actor = (await response.json()).data.currentUser.id;
  assert.ok(actor);
  assert.deepEqual(await events(), { items: [] });
  try {
    assert.equal(await observe(), "ok");
    await expect
      .poll(changes, { timeout })
      .toEqual([{ status: "ready", calendars: true, events: true }]);
  } finally {
    await page.evaluate(() => capabilityFixture.stopCalendar());
  }
  if (mobile) {
    assert.deepEqual(await setup(), { code: "unavailable" });
    await expect(modal).toHaveCount(0);
  } else {
    assert.deepEqual(await setup(), { status: "opened" });
    const header = modal.getByRole("heading", {
      level: 1,
      name: fa ? "تقویم" : "Calendar",
      exact: true,
    });
    await expect(header).toBeVisible({ timeout });
    await expect(header).toBeInViewport();
    assert.deepEqual(await setup(), { code: "busy" });
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0, { timeout });
  }
  await syntheticAvailability(page, expect, workspace.id, actor, read, events);
  assert.deepEqual(await read(), { items: [] });
  assert.equal((await changes()).length, 1);
}
