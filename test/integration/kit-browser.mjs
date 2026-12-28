// The browser profiles of the kit, with real Chromium input.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openBrowser, profiles } from "@hashieh-ext/test-kit/browser";
import { keys, listenToKeys } from "./kit-keys.mjs";
import { compare } from "./kit-compare.mjs";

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

test("keys do what editor.ui.press says", async (t) => {
  const { page, close } = await openBrowser();
  t.after(close);
  for (const [html, expected] of Object.entries(keys)) {
    for (const key of ["Enter", "Control+Enter", " "]) {
      await page.setContent(html);
      await page.evaluate(`(${listenToKeys})()`);
      await page.keyboard.press(key === " " ? "Space" : key);
      const seen = await page.evaluate(() => window.seen.join());
      assert.equal(seen, expected[key] ?? "", `${html} ${key}`);
    }
  }
});

// The example of packages/test-kit/README.md, "Where the simulated page differs".
test("a view of a plugin runs in a real page", async (t) => {
  function mount(element) {
    element.innerHTML = '<p>Drop a picture</p><img alt="">';
    element.ondragover = (event) => event.preventDefault();
    element.ondrop = (event) => {
      event.preventDefault();
      const [file] = event.dataTransfer.files;
      element.lastChild.src = URL.createObjectURL(file);
    };
  }
  const { page, close } = await openBrowser();
  t.after(close);
  await page.setContent("<main></main>");
  await page.evaluate(`(${mount})(document.querySelector("main"))`);
  const transfer = await page.evaluateHandle(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 7;
    const picture = await new Promise((done) => canvas.toBlob(done));
    const data = new DataTransfer();
    data.items.add(new File([picture], "a.png", { type: "image/png" }));
    return data;
  });
  await page.dispatchEvent("main", "drop", { dataTransfer: transfer });
  await page.waitForFunction(() => document.images[0].naturalWidth === 7);
});

// Whatever `editor.ui` does, the same page does with the mouse and the keyboard
// of Chromium.
test("the kit does what Chromium does", (t) => compare(t));
