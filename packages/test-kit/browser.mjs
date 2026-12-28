// A real browser for what the simulators cannot show: layout, rendering, focus,
// and input from a mouse, a finger or a pen. The events are trusted, as from a
// person. Needs `playwright-core` and Chromium.
import { chromium } from "playwright-core";

export const profiles = Object.freeze({
  desktop: {
    input: "mouse",
    viewport: { width: 1440, height: 900 },
  },
  phone: {
    input: "touch",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
  },
  tablet: {
    input: "pen",
    viewport: { width: 820, height: 1180 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  },
});

const sessions = new WeakMap();
const inputs = new WeakMap();

function cdp(page) {
  let session = sessions.get(page);
  if (!session) {
    session = page.context().newCDPSession(page);
    sessions.set(page, session);
  }
  return session;
}

const mouseTypes = {
  down: "mousePressed",
  move: "mouseMoved",
  up: "mouseReleased",
};

/**
 * One stroke in CSS pixels of the page, or of the element `on`: down at the
 * first point, a move to each next one, then up. `end: "cancel"` is a touch
 * that the browser takes over, `end: "none"` leaves it pressed.
 */
export async function pointer(
  page,
  {
    type = inputs.get(page) ?? "mouse",
    points,
    pressure = 0.5,
    end = "up",
    on,
  },
) {
  if (!["mouse", "touch", "pen"].includes(type)) {
    throw new Error(`Unknown pointer type: ${type}`);
  }
  if (!points?.length) throw new Error("Give the points of the stroke");
  if (!["up", "cancel", "none"].includes(end)) {
    throw new Error(`Unknown end of a stroke: ${end}`);
  }
  if (end === "cancel" && type !== "touch") {
    throw new Error("Only a touch can be cancelled");
  }
  let origin = { x: 0, y: 0 };
  if (on) {
    origin = await on.boundingBox();
    if (!origin) throw new Error("The element of the stroke is not visible");
  }
  const session = await cdp(page);
  const places = points.map(([x, y]) => ({ x: origin.x + x, y: origin.y + y }));
  if (type === "touch") {
    const send = (name, place) =>
      session.send("Input.dispatchTouchEvent", {
        type: name,
        touchPoints: place ? [{ ...place, force: pressure }] : [],
      });
    await send("touchStart", places[0]);
    for (const place of places.slice(1)) await send("touchMove", place);
    if (end !== "none") await send(end === "up" ? "touchEnd" : "touchCancel");
    return;
  }
  const send = (step, place, pressed) =>
    session.send("Input.dispatchMouseEvent", {
      ...place,
      type: mouseTypes[step],
      pointerType: type,
      button: "left",
      buttons: pressed ? 1 : 0,
      clickCount: step === "move" ? 0 : 1,
      force: pressed ? pressure : 0,
    });
  await send("down", places[0], true);
  for (const place of places.slice(1)) await send("move", place, true);
  if (end === "up") await send("up", places.at(-1), false);
}

/**
 * A Chromium page as one of `profiles`, for a page of your own or a running
 * AFFiNE. `CHROME_BIN` or `executablePath` picks another Chromium.
 */
export async function openBrowser({
  profile = "desktop",
  executablePath = process.env.CHROME_BIN || undefined,
  ...context
} = {}) {
  const chosen = typeof profile === "string" ? profiles[profile] : profile;
  if (!chosen) throw new Error(`Unknown profile: ${profile}`);
  const { input = "mouse", ...device } = chosen;
  const browser = await chromium.launch({ executablePath });
  let page;
  try {
    page = await browser.newPage({ ...device, ...context });
  } catch (error) {
    await browser.close();
    throw error;
  }
  inputs.set(page, input);
  const close = () => browser.close();
  return {
    browser,
    page,
    pointer: (stroke) => pointer(page, stroke),
    close,
    [Symbol.asyncDispose]: close,
  };
}
