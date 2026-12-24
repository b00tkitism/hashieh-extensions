// The browser profiles of the kit, with real Chromium input.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser, profiles } from "@affine-ext/test-kit/browser";

const listen = () => {
  const pad = document.querySelector("#pad");
  window.seen = [];
  for (const type of [
    "pointerdown",
    "pointermove",
    "pointerup",
    "pointercancel",
  ]) {
    pad.addEventListener(type, (event) => {
      window.seen.push({
        type,
        pointerType: event.pointerType,
        trusted: event.isTrusted,
        pressure: Math.round(event.pressure * 10) / 10,
        at: [Math.round(event.offsetX), Math.round(event.offsetY)],
      });
    });
  }
};
const content = `<meta name="viewport" content="width=device-width">
<body style="margin:0"><div id="pad" style="position:absolute;left:20px;top:30px;width:200px;height:200px;touch-action:none"></div>`;

async function open(t, profile) {
  const browser = await openBrowser({ profile });
  t.after(browser.close);
  await browser.page.setContent(content);
  await browser.page.evaluate(listen);
  const seen = () => browser.page.evaluate(() => window.seen.splice(0));
  return { ...browser, seen, on: browser.page.locator("#pad") };
}

test("a pen on a tablet has pressure and is trusted", async (t) => {
  const { page, pointer, seen, on } = await open(t, "tablet");
  assert.equal(
    await page.evaluate(() => matchMedia("(pointer: coarse)").matches),
    true,
  );
  await pointer({
    points: [
      [10, 10],
      [50, 60],
    ],
    pressure: 0.3,
    on,
  });
  const events = await seen();
  assert.deepEqual(
    events.map(({ type, pointerType, trusted, pressure }) => [
      type,
      pointerType,
      trusted,
      pressure,
    ]),
    [
      ["pointerdown", "pen", true, 0.3],
      ["pointermove", "pen", true, 0.3],
      ["pointerup", "pen", true, 0],
    ],
  );
  assert.deepEqual(events[1].at, [50, 60]);
});

test("a finger on a phone can be cancelled", async (t) => {
  const { page, pointer, seen, on } = await open(t, "phone");
  assert.equal(
    await page.evaluate(() => innerWidth),
    profiles.phone.viewport.width,
  );
  await pointer({
    points: [
      [10, 10],
      [40, 40],
    ],
    on,
    end: "cancel",
  });
  const events = await seen();
  assert.equal(events[0].type, "pointerdown");
  assert.equal(events.at(-1).type, "pointercancel");
  assert.ok(
    events.every((event) => event.pointerType === "touch" && event.trusted),
  );
  await assert.rejects(
    pointer({ type: "pen", points: [[1, 1]], end: "cancel" }),
    /touch/,
  );
});

test("a mouse on a desktop", async (t) => {
  const { pointer, seen, on } = await open(t, "desktop");
  await pointer({
    points: [
      [5, 5],
      [25, 25],
    ],
    on,
  });
  assert.deepEqual(
    (await seen()).map(({ type, pointerType }) => `${type} ${pointerType}`),
    ["pointerdown mouse", "pointermove mouse", "pointerup mouse"],
  );
});
