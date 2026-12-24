// One page for the process, from happy-dom. Nothing is laid out or painted. The
// scripts of AFFiNE are loaded into it once, as into a browser tab: the page is
// kept, and only its globals come and go with the workspaces that use it.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { stopPlatform } from "./runtime.mjs";

// Node has its own of these, and the page's take the place of them: it accepts
// only its own events, and its forms and `navigator` are a browser's.
const replaced = [
  "customElements",
  "Event",
  "EventTarget",
  "CustomEvent",
  "MessageEvent",
  "FormData",
  "Navigator",
  "navigator",
  "reportError",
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

// What a 2D context can draw, none of which shows here.
const draws = [
  "arc arcTo beginPath bezierCurveTo clearRect clip closePath",
  "drawFocusIfNeeded drawImage ellipse fill fillRect fillText lineTo moveTo",
  "putImageData quadraticCurveTo rect reset resetTransform restore rotate",
  "roundRect save scale setLineDash setTransform stroke strokeRect strokeText",
  "transform translate",
]
  .join(" ")
  .split(" ");
const nothing = () => {};

/** A context that takes every call of a browser's, and keeps what is set. */
function context2d(window, canvas) {
  const gradient = () => ({ addColorStop: nothing });
  const pixels = (width, height) => ({
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  });
  return {
    ...Object.fromEntries(draws.map((name) => [name, nothing])),
    canvas,
    font: "",
    measureText(text) {
      const [size] = this.font.match(/\d+(?=px)/) ?? [16];
      return { width: (text.length * size) / 2 };
    },
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createConicGradient: gradient,
    createPattern: () => ({ setTransform: nothing }),
    createImageData: (width, height) =>
      pixels(width.width ?? width, width.height ?? height),
    getImageData: (_x, _y, width, height) => pixels(width, height),
    getLineDash: () => [],
    getTransform: () => new window.DOMMatrix(),
    getContextAttributes: () => ({ alpha: true }),
    isContextLost: () => false,
    isPointInPath: () => false,
    isPointInStroke: () => false,
  };
}

class Path2D {}
for (const name of [
  "addPath",
  "arc",
  "arcTo",
  "bezierCurveTo",
  "closePath",
  "ellipse",
  "lineTo",
  "moveTo",
  "quadraticCurveTo",
  "rect",
  "roundRect",
]) {
  Path2D.prototype[name] = nothing;
}

function measure(window) {
  // One for each canvas, as in a browser. There is no other kind of context.
  const contexts = new WeakMap();
  function getContext(type) {
    if (type !== "2d") return null;
    let context = contexts.get(this);
    if (!context) contexts.set(this, (context = context2d(window, this)));
    return context;
  }
  window.HTMLCanvasElement.prototype.getContext = getContext;
  if (window.OffscreenCanvas) {
    window.OffscreenCanvas.prototype.getContext = getContext;
  }
  window.HTMLCanvasElement.prototype.toBlob = function (callback, type) {
    queueMicrotask(() => callback(picture(type)));
  };
  if (window.OffscreenCanvas) {
    window.OffscreenCanvas.prototype.convertToBlob = async (options) =>
      picture(options?.type);
  }
}

/** `FormData` of Node, which `fetch` sends, filled from a form of the page. */
function formData(window, { PropertySymbol }) {
  const Fields = window.FormData;
  // Of a field without a file, happy-dom makes a `File` of its own.
  const ofNode = (value) => {
    const bytes = value[PropertySymbol.buffer];
    return bytes ? new File([bytes], value.name, value) : value;
  };
  return class FormData extends globalThis.FormData {
    constructor(form, submitter) {
      super();
      if (form === undefined) return;
      for (const [name, value] of new Fields(form, submitter)) {
        this.append(name, ofNode(value));
      }
    }
  };
}

/** `FileReader` of the page, which reads a `Blob` of Node after its bytes. */
function fileReader(window) {
  const { Blob: PageBlob, FileReader: Base, ProgressEvent } = window;
  return class FileReader extends Base {
    /** The read that waits for bytes. */
    #pending;
    #read(method, blob, rest) {
      const read = (from) => Base.prototype[method].call(this, from, ...rest);
      // happy-dom refuses what is no Blob, or a second read at a time.
      if (!(blob instanceof globalThis.Blob) || this.readyState === 1) {
        read(blob);
        return;
      }
      this.readyState = 1;
      const pending = blob.arrayBuffer().then((bytes) => {
        if (this.#pending !== pending) return;
        this.#pending = undefined;
        this.readyState = 0;
        read(new PageBlob([bytes], { type: blob.type }));
      });
      this.#pending = pending;
    }
    readAsArrayBuffer(blob) {
      this.#read("readAsArrayBuffer", blob, []);
    }
    readAsBinaryString(blob) {
      this.#read("readAsBinaryString", blob, []);
    }
    readAsDataURL(blob) {
      this.#read("readAsDataURL", blob, []);
    }
    readAsText(blob, encoding) {
      this.#read("readAsText", blob, [encoding]);
    }
    abort() {
      if (!this.#pending) return super.abort();
      this.#pending = undefined;
      this.readyState = 2;
      this.result = null;
      this.dispatchEvent(new ProgressEvent("abort"));
      this.dispatchEvent(new ProgressEvent("loadend"));
    }
  };
}

/**
 * `Blob`, `File` and the rest stay those of Node, which storage and `fetch` of
 * the kit take. The page gets the same classes, as `window.File` is `File` in a
 * browser, and what happy-dom makes of them takes these.
 */
function shareClasses(window, dom) {
  window.FormData = formData(window, dom);
  window.FileReader = fileReader(window);
  for (const name of ["Blob", "File"]) {
    const Ours = globalThis[name];
    Object.defineProperty(window[name], Symbol.hasInstance, {
      configurable: true,
      value(value) {
        const own = Function.prototype[Symbol.hasInstance];
        return value instanceof Ours || own.call(this, value);
      },
    });
    window[name] = Ours;
  }
  window.DOMException = DOMException;
  window.URL = URL;
}

/**
 * happy-dom keeps to itself what a handler throws. A browser reports it, so that
 * a test with such a bug fails, as it does without a page. React reports what
 * it catches with `reportError`, which happy-dom lacks.
 */
function reportErrors(window, { PropertySymbol }) {
  const report = (error) => {
    const event = new window.ErrorEvent("error", {
      message: String(error?.message ?? error),
      error,
      cancelable: true,
    });
    const uncaught = (thrown) =>
      process.nextTick(() => {
        throw thrown;
      });
    try {
      window.dispatchEvent(event);
    } catch (thrown) {
      // Of a handler of the `error` event itself.
      uncaught(thrown);
    }
    if (!event.defaultPrevented) uncaught(error);
  };
  window[PropertySymbol.dispatchError] = report;
  window.reportError = report;
}

/**
 * Leaving a page, happy-dom cancels what waits but not its note of it: no later
 * timeout without a delay would run, and an observer whose report waited would
 * never report again. So neither is noted here.
 */
function keepScheduling(window) {
  const { setTimeout: delayed } = window;
  // happy-dom runs all without a delay in one timer. To Node, 0 is 1 anyway.
  window.setTimeout = (run, delay, ...args) =>
    delayed.call(window, run, delay || 1, ...args);
  window.queueMicrotask = (run) =>
    queueMicrotask(() => {
      try {
        run();
      } catch (error) {
        window.reportError(error);
      }
    });
}

/**
 * The elements of a page, so that a name can be defined again after a reload.
 * A module that a test imports runs once, and its elements must still work: an
 * element of a forgotten name keeps its last class until a new one is defined.
 */
function elementRegistry({ customElements }, { PropertySymbol }) {
  const defined = customElements[PropertySymbol.registry];
  const classes = customElements[PropertySymbol.classRegistry];
  const earlier = new Map();
  // happy-dom waits for what `connectedCallback` returns, and drops a
  // rejection. A browser leaves it unhandled, as this does.
  defined.set = (name, definition) => {
    const callbacks = definition.lifecycleCallbacks;
    const connected = callbacks.connectedCallback;
    if (connected) {
      callbacks.connectedCallback = function () {
        const result = connected.call(this);
        if (result instanceof Promise) result.then();
        return result;
      };
    }
    return Map.prototype.set.call(defined, name, definition);
  };
  // What makes an element asks here, and `get` and `define` do not see these.
  defined.get = (name) =>
    Map.prototype.get.call(defined, name) ?? earlier.get(name);
  customElements.get = (name) =>
    defined.has(name) ? defined.get(name).elementClass : undefined;
  return {
    names: () => defined.keys(),
    forget(name) {
      const definition = defined.get(name);
      earlier.set(name, definition);
      defined.delete(name);
      classes.delete(definition.elementClass);
    },
  };
}

/**
 * A page cannot be loaded anew without its scripts, so it is put back instead.
 * `keep` notes what loading scripts changes; `reset` takes away whatever else
 * came. What is changed on prototypes stays.
 */
function pageState(window, dom) {
  const { PropertySymbol, WindowBrowserContext } = dom;
  const { document, happyDOM, location } = window;
  const address = location.href;
  const viewport = {
    width: window.innerWidth,
    height: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio,
  };
  const device = structuredClone(happyDOM.settings.device);
  const { documentElement: html, head, body } = document;
  const lasting = [html, head, body];
  const elements = elementRegistry(window, dom);
  // Tests also replace what is there, such as `window.open` or `window.name`.
  const holders = [
    window,
    document,
    ...lasting,
    window.navigator,
    window.history,
    window.location,
    window.screen,
  ];
  const properties = () =>
    holders.map(
      (holder) =>
        new Map(Object.entries(Object.getOwnPropertyDescriptors(holder))),
    );
  const same = (a, b) =>
    !!a && !!b && a.value === b.value && a.get === b.get && a.set === b.set;

  /** What can be added to a page, each with how to take it away. */
  function additions() {
    const found = [];
    for (const name of elements.names()) {
      found.push([`element ${name}`, () => elements.forget(name)]);
    }
    for (const parent of [document, html, head]) {
      for (const node of parent.childNodes) {
        found.push([node, () => node.remove()]);
      }
    }
    for (const sheet of document.adoptedStyleSheets) {
      found.push([
        sheet,
        () => {
          document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
            (other) => other !== sheet,
          );
        },
      ]);
    }
    for (const target of [window, document, ...lasting]) {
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
      // Of a `MutationObserver`.
      for (const observer of target[PropertySymbol.mutationListeners] ?? []) {
        found.push([
          observer,
          () => target[PropertySymbol.unobserveMutations](observer),
        ]);
      }
    }
    return found;
  }

  const present = () => new Set(additions().map(([item]) => item));
  const kept = present();
  const original = properties();

  /** Also the marks that say listeners are there, as React leaves them. */
  function restoreProperties() {
    holders.forEach((holder, index) => {
      const known = original[index];
      for (const key of Object.getOwnPropertyNames(holder)) {
        if (!known.has(key)) Reflect.deleteProperty(holder, key);
      }
      for (const [key, descriptor] of known) {
        if (!same(Object.getOwnPropertyDescriptor(holder, key), descriptor))
          Reflect.defineProperty(holder, key, descriptor);
      }
    });
  }

  return {
    async keep(load) {
      const before = present();
      const were = properties();
      load();
      // Scripts that were not loaded yet may import a part of themselves, which
      // arrives a moment later, as AFFiNE does with its animations.
      if ([...present()].some((item) => !before.has(item))) {
        await new Promise((done) => setImmediate(done));
      }
      for (const item of present()) {
        if (!before.has(item)) kept.add(item);
      }
      properties().forEach((now, index) => {
        for (const [key, descriptor] of now) {
          if (!same(were[index].get(key), descriptor))
            original[index].set(key, descriptor);
        }
      });
    },
    /** As a reload, for elements: all that scripts did not define. */
    forgetElements() {
      for (const name of elements.names()) {
        if (!kept.has(`element ${name}`)) elements.forget(name);
      }
    },
    reset() {
      // First, so that the page itself forgets what these elements had.
      body.replaceChildren();
      for (const [item, remove] of additions()) {
        if (!kept.has(item)) remove();
      }
      if (html.parentNode !== document) document.append(html);
      if (head.parentNode !== html) html.prepend(head);
      if (body.parentNode !== html) html.append(body);
      for (const element of lasting) {
        for (const { name } of Array.from(element.attributes)) {
          element.removeAttribute(name);
        }
      }
      restoreProperties();
      window.getSelection().removeAllRanges();
      window.scrollTo(0, 0);
      for (const element of lasting) element.scrollTop = element.scrollLeft = 0;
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
  shareClasses(window, dom);
  reportErrors(window, dom);
  keepScheduling(window);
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
  globals.set("Path2D", globalThis.Path2D ?? Path2D);
  measure(window);
  const state = pageState(window, dom);
  /** The editors whose host runs on this page. */
  const running = new Set();

  /** What the globals were, while the page's are in their place. */
  let before;
  return {
    window,
    keep: state.keep,
    start: (editor) => running.add(editor),
    // With another host at work, its elements are in use.
    stop(editor) {
      running.delete(editor);
      if (!running.size) state.forgetElements();
    },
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
    start: opened.start,
    stop: opened.stop,
    release() {
      if (released) return;
      released = true;
      if (--users === 0) opened.uninstall();
    },
  };
}
