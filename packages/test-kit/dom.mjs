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

function findHappyDOM(checkout) {
  try {
    return import.meta.resolve("happy-dom");
  } catch (cause) {
    if (checkout === undefined) {
      throw new Error("Add happy-dom to your devDependencies for dom: true", {
        cause,
      });
    }
    const found = createRequire(resolve(checkout, "package.json")).resolve(
      "happy-dom",
    );
    return pathToFileURL(found).href;
  }
}

async function happyDOM(checkout) {
  const entry = findHappyDOM(checkout);
  const [{ Window, PropertySymbol }, context] = await Promise.all([
    import(entry),
    // Not exported, and the only way to all cookies of a window.
    import(new URL("window/WindowBrowserContext.js", entry)),
  ]);
  return { Window, PropertySymbol, WindowBrowserContext: context.default };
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

/**
 * A page cannot be loaded anew without its scripts, so it is put back instead.
 * `keep` notes what loading scripts adds; `reset` takes away whatever else came.
 */
function pageState(window, { PropertySymbol, WindowBrowserContext }) {
  const { document, customElements, happyDOM, location } = window;
  const address = location.href;
  const viewport = {
    width: window.innerWidth,
    height: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio,
  };
  const device = structuredClone(happyDOM.settings.device);
  const lasting = [document.documentElement, document.head, document.body];

  /** What can be added to a page, each with how to take it away. */
  function additions() {
    const found = [];
    const names = customElements[PropertySymbol.registry];
    for (const [name, { elementClass }] of names) {
      found.push([
        `element ${name}`,
        () => {
          names.delete(name);
          customElements[PropertySymbol.classRegistry].delete(elementClass);
        },
      ]);
    }
    for (const node of document.head.childNodes) {
      found.push([node, () => node.remove()]);
    }
    for (const [index, target] of [window, document, ...lasting].entries()) {
      // Also the marks that say listeners are there, as React leaves them.
      for (const key of Object.getOwnPropertyNames(target)) {
        found.push([
          `${index} ${key}`,
          () => Reflect.deleteProperty(target, key),
        ]);
      }
      const phases = target[PropertySymbol.listeners];
      for (const [phase, types] of Object.entries(phases)) {
        for (const [type, listeners] of types) {
          for (const listener of listeners) {
            const capture = phase === "capturing";
            found.push([
              listener,
              () => target.removeEventListener(type, listener, capture),
            ]);
          }
        }
      }
      const handlers = target[PropertySymbol.propertyEventListeners];
      for (const [name, handler] of handlers ?? []) {
        found.push([handler, () => handlers.delete(name)]);
      }
    }
    return found;
  }

  const present = () => new Set(additions().map(([item]) => item));
  const kept = present();
  return {
    async keep(load) {
      const before = present();
      load();
      // Scripts that were not loaded yet may import a part of themselves, which
      // arrives a moment later, as AFFiNE does with its animations.
      if ([...present()].some((item) => !before.has(item))) {
        await new Promise((done) => setImmediate(done));
      }
      for (const item of present()) {
        if (!before.has(item)) kept.add(item);
      }
    },
    reset() {
      // First, so that the page itself forgets what these elements had.
      document.body.replaceChildren();
      for (const [item, remove] of additions()) {
        if (!kept.has(item)) remove();
      }
      for (const element of lasting) {
        for (const { name } of Array.from(element.attributes)) {
          element.removeAttribute(name);
        }
      }
      window.localStorage.clear();
      window.sessionStorage.clear();
      new WindowBrowserContext(window)
        .getBrowserContext()
        .cookieContainer.clearCookies();
      Object.assign(happyDOM.settings.device, device);
      happyDOM.setViewport(viewport);
      happyDOM.setURL(address);
      window.history.replaceState(null, "");
    },
  };
}

async function create(checkout) {
  const dom = await happyDOM(checkout);
  const window = new dom.Window({ url: "https://kit.example.test" });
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
  const state = pageState(window, dom);

  /** What the globals were, while the page's are in their place. */
  let before;
  return {
    window,
    keep: state.keep,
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
      // The next workspace finds what a new page has.
      state.reset();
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
    keep: opened.keep,
    release() {
      if (released) return;
      released = true;
      if (--users === 0) opened.uninstall();
    },
  };
}
