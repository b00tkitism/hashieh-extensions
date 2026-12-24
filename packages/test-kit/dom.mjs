// One page for the process, from happy-dom. Nothing is laid out or painted. The
// scripts of AFFiNE are loaded into it once, as into a browser tab: the page is
// kept, and only its globals come and go with the workspaces that use it.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { stopPlatform } from "./runtime.mjs";

// Node has its own of these, and the page accepts only its own events.
const replaced = [
  "customElements",
  "Event",
  "EventTarget",
  "CustomEvent",
  "MessageEvent",
];

let page;
let users = 0;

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

// Enough for code that places things. There is no layout.
const quadOf = (window) =>
  class {
    constructor(...points) {
      this.points = points;
    }
    getBounds() {
      const [xs, ys] = ["x", "y"].map((key) => this.points.map((p) => p[key]));
      const [x, y] = [Math.min(...xs), Math.min(...ys)];
      return new window.DOMRect(x, y, Math.max(...xs) - x, Math.max(...ys) - y);
    }
  };

function measure(window) {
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
  const globals = new Map();
  for (const key of Object.getOwnPropertyNames(window)) {
    if (!(key in globalThis) || replaced.includes(key))
      globals.set(key, window[key]);
  }
  globals.set("window", window);
  // Functions of the window need it as `this`; classes keep their names.
  for (const key of [
    "getComputedStyle",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "matchMedia",
  ]) {
    globals.set(key, window[key].bind(window));
  }
  globals.set("DOMQuad", globalThis.DOMQuad ?? quadOf(window));
  measure(window);

  /** What the globals were, while the page's are in their place. */
  let before;
  return {
    window,
    install() {
      if (before) return;
      before = new Map();
      for (const [key, value] of globals) {
        before.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
        Object.defineProperty(globalThis, key, {
          configurable: true,
          writable: true,
          value,
        });
      }
    },
    uninstall() {
      if (!before) return;
      // A timer of a disposed workspace must not run, and finds no `window`.
      stopPlatform(window);
      window.happyDOM.abort().catch(console.warn);
      // The next workspace finds an empty page and no saved values.
      window.document.body.replaceChildren();
      window.localStorage.clear();
      window.sessionStorage.clear();
      for (const [key, descriptor] of before) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else delete globalThis[key];
      }
      before = undefined;
    },
  };
}

/**
 * The open page, if there is one. Its globals are those of the process, so a
 * workspace without a page shares its scripts while it is open: a second copy
 * would define the page's elements again.
 */
export const joinPage = async () => (users ? openPage() : undefined);

/** The page of the process, with its globals until `release()` of all. */
export async function openPage(checkout) {
  users++;
  let opened;
  try {
    opened = await (page ??= create(checkout));
  } catch (error) {
    users--;
    page = undefined;
    throw error;
  }
  opened.install();
  let released = false;
  return {
    window: opened.window,
    release() {
      if (released) return;
      released = true;
      if (--users === 0) opened.uninstall();
    },
  };
}
