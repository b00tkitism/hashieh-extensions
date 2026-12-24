// One page for the workspace, from happy-dom. Nothing is laid out or painted.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { closePlatform } from "./runtime.mjs";

// Node has its own of these, and the page accepts only its own events.
const replaced = [
  "customElements",
  "Event",
  "EventTarget",
  "CustomEvent",
  "MessageEvent",
];

let current;

// One transparent pixel. A canvas draws nothing, so this is every picture of it.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
// Node's Blob, as everywhere else in a test.
const picture = (type = "image/png") => new Blob([png], { type });

async function happyDOM(checkout) {
  try {
    return await import("happy-dom");
  } catch (cause) {
    if (checkout === undefined) {
      throw new Error("Add happy-dom to your devDependencies for dom: true", {
        cause,
      });
    }
    const found = createRequire(resolve(checkout, "package.json")).resolve(
      "happy-dom",
    );
    return import(pathToFileURL(found));
  }
}

function measure(window) {
  // Enough for code that places things. There is no layout.
  globalThis.DOMQuad ??= class {
    constructor(...points) {
      this.points = points;
    }
    getBounds() {
      const [xs, ys] = ["x", "y"].map((key) => this.points.map((p) => p[key]));
      const [x, y] = [Math.min(...xs), Math.min(...ys)];
      return new window.DOMRect(x, y, Math.max(...xs) - x, Math.max(...ys) - y);
    }
  };
  // Every character is half as wide as it is high.
  window.HTMLCanvasElement.prototype.getContext = () => ({
    font: "",
    measureText(text) {
      const [size] = this.font.match(/\d+(?=px)/) ?? [16];
      return { width: (text.length * size) / 2 };
    },
  });
  window.HTMLCanvasElement.prototype.toBlob = function (callback, type) {
    queueMicrotask(() => callback(picture(type)));
  };
  if (window.OffscreenCanvas) {
    window.OffscreenCanvas.prototype.convertToBlob = async (options) =>
      picture(options?.type);
  }
}

async function create(checkout) {
  const { Window } = await happyDOM(checkout);
  const window = new Window({ url: "https://kit.example.test" });
  const before = new Map();
  const define = (key, value) => {
    if (!before.has(key))
      before.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  };
  for (const key of Object.getOwnPropertyNames(window)) {
    if (!(key in globalThis) || replaced.includes(key))
      define(key, window[key]);
  }
  define("window", window);
  // Functions of the window need it as `this`; classes keep their names.
  for (const key of [
    "getComputedStyle",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "matchMedia",
  ]) {
    define(key, window[key].bind(window));
  }
  measure(window);
  return {
    window,
    users: 0,
    async close() {
      for (const [key, descriptor] of before) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
      delete globalThis.DOMQuad;
      closePlatform(window);
      await window.happyDOM.abort();
      window.close();
    },
  };
}

/** The page of the process, until every workspace that asked for it is gone. */
export async function openPage(checkout) {
  current ??= create(checkout);
  const opened = current;
  const page = await opened;
  page.users++;
  let released = false;
  return {
    window: page.window,
    release() {
      if (released) return;
      released = true;
      if (--page.users === 0 && current === opened) {
        current = undefined;
        page.close().catch(console.warn);
      }
    },
  };
}
