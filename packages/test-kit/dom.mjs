// One page for the process, from happy-dom. Nothing is laid out or painted. The
// scripts of AFFiNE are loaded into it once, as into a browser tab: the page is
// kept, and only its globals come and go with the workspaces that use it.
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { fillGaps } from "./gaps.mjs";
import { inside, look, outward } from "./page.mjs";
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

// Its own, as a test can put a clock in the place of these.
const { setImmediate: later } = globalThis;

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
  // Not exported, and the only way to all cookies of a window, to what a
  // selector finds and to what a computed style comes from.
  const inner = [
    "window/WindowBrowserContext",
    "query-selector/QuerySelector",
    "query-selector/SelectorItem",
    "query-selector/SelectorParser",
    "css/declaration/computed-style/CSSComputedStyle",
  ];
  const [{ Window, PropertySymbol }, ...parts] = await Promise.all([
    import(entry),
    ...inner.map((path) => import(new URL(`${path}.js`, entry))),
  ]);
  return {
    Window,
    PropertySymbol,
    ...Object.fromEntries(
      parts.map((part, index) => [
        inner[index].split("/").at(-1),
        part.default,
      ]),
    ),
  };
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
    fillStyle: "#000000",
    font: "10px sans-serif",
    globalAlpha: 1,
    lineWidth: 1,
    strokeStyle: "#000000",
    textAlign: "start",
    textBaseline: "alphabetic",
    measureText(text) {
      const size = Number(this.font.match(/[\d.]+(?=px)/)?.[0] ?? 10);
      return {
        width: (text.length * size) / 2,
        fontBoundingBoxAscent: size,
        fontBoundingBoxDescent: size / 4,
      };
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

/** By its own attribute, or by a `<fieldset>` but not in its first `<legend>`. */
export function disabled(field) {
  if (!field.matches("button,fieldset,input,select,textarea")) return false;
  if (field.disabled) return true;
  const around = "fieldset[disabled]";
  for (let set = field.closest(around); set; ) {
    const legend = [...set.children].find((each) => each.tagName === "LEGEND");
    if (!legend?.contains(field)) return true;
    set = set.parentElement?.closest(around);
  }
  return false;
}

export const submits = (field) =>
  field.tagName === "BUTTON"
    ? field.type === "submit"
    : field.type === "submit" || field.type === "image";

/**
 * The names and values that a form sends, as HTML says. happy-dom's own list
 * has of a `<select>` one value, and has disabled fields.
 */
function formEntries(form, submitter, { PropertySymbol }) {
  // An event may name the form itself, which `form` of a field does not.
  const self = form[PropertySymbol.proxy] ?? form;
  if (submitter) {
    if (!submits(submitter)) throw new TypeError("Not a submit button");
    if (submitter.form !== self) {
      throw new DOMException("The button is of no such form", "NotFoundError");
    }
  }
  // Of a field without a file, happy-dom makes a `File` of its own.
  const ofNode = (file) => {
    const bytes = file[PropertySymbol.buffer];
    return bytes ? new File([bytes], file.name, file) : file;
  };
  const found = [];
  // Fields outside the form can name it in their `form` attribute.
  const root = self.getRootNode();
  for (const field of root.querySelectorAll("button,input,select,textarea")) {
    const id = field.getAttribute("form");
    const owner =
      id !== null && field.isConnected ? root.getElementById(id) : field.form;
    if (owner !== self || disabled(field) || field.closest("datalist")) {
      continue;
    }
    const { name, type, tagName } = field;
    const button =
      tagName === "BUTTON" ||
      ["button", "reset"].includes(type) ||
      submits(field);
    if (button && field !== submitter) continue;
    if (type === "image") {
      const prefix = name ? `${name}.` : "";
      found.push([`${prefix}x`, "0"], [`${prefix}y`, "0"]);
    } else if (!name) {
      continue;
    } else if (tagName === "SELECT") {
      for (const option of field.options) {
        const off = option.disabled || option.closest("optgroup[disabled]");
        if (option.selected && !off) found.push([name, option.value]);
      }
    } else if (type === "checkbox" || type === "radio") {
      if (field.checked) found.push([name, field.value]);
    } else if (type === "file") {
      const files = Array.from(field.files);
      if (!files.length) {
        files.push(new File([], "", { type: "application/octet-stream" }));
      }
      for (const file of files) found.push([name, ofNode(file)]);
    } else {
      found.push([name, field.value]);
    }
  }
  return found;
}

/** `FormData` of Node, which `fetch` sends, filled from a form of the page. */
function formData(window, dom) {
  return class FormData extends globalThis.FormData {
    constructor(form, submitter) {
      super();
      if (form === undefined) return;
      if (!(form instanceof window.HTMLFormElement)) {
        throw new TypeError("Not a form");
      }
      for (const [name, value] of formEntries(form, submitter, dom)) {
        this.append(name, value);
      }
    }
  };
}

/** For `requestSubmit()` happy-dom names the form as what submitted it. */
function submitEvents({ HTMLFormElement, SubmitEvent }) {
  const { prototype } = HTMLFormElement;
  const { dispatchEvent } = prototype;
  prototype.dispatchEvent = function (event) {
    if (event instanceof SubmitEvent && event.submitter?.tagName === "FORM") {
      event.submitter = null;
    }
    return dispatchEvent.call(this, event);
  };
}

/**
 * happy-dom takes no `Blob` here. A PNG gets its own size and others one pixel,
 * as nothing is drawn. What is no picture is refused, as in a browser.
 */
function decodePictures(window) {
  const { createImageBitmap: create, OffscreenCanvas } = window;
  window.createImageBitmap = async (source, ...part) => {
    if (!(source instanceof Blob)) return create.call(window, source, ...part);
    const start = Buffer.from(await source.slice(0, 24).arrayBuffer());
    const text = start.toString("latin1");
    const isPNG = text.startsWith("\x89PNG\r\n\x1a\n") && start.length === 24;
    const isOther =
      ["\xff\xd8\xff", "GIF87a", "GIF89a"].some((each) =>
        text.startsWith(each),
      ) ||
      (text.startsWith("RIFF") && text.slice(8, 12) === "WEBP");
    if (!isPNG && !isOther) {
      throw new DOMException("This is no picture", "InvalidStateError");
    }
    const [width, height] = isPNG
      ? [start.readUInt32BE(16), start.readUInt32BE(20)]
      : [1, 1];
    return create.call(window, new OffscreenCanvas(width, height), ...part);
  };
}

/** A click on a link with `download` gets a file, and the page stays. */
function downloads({ HTMLAnchorElement, HTMLElement }) {
  const { prototype } = HTMLAnchorElement;
  const { dispatchEvent: follow } = prototype;
  const { dispatchEvent } = HTMLElement.prototype;
  prototype.dispatchEvent = function (event) {
    const run = this.hasAttribute("download") ? dispatchEvent : follow;
    return run.call(this, event);
  };
}

/** React ranks an update by the event that `window.event` names. */
function currentEvent(window) {
  // Not `window.EventTarget`, which is a class of its own.
  const prototype = Object.getPrototypeOf(window.Node.prototype);
  const { dispatchEvent } = prototype;
  window.event = undefined;
  prototype.dispatchEvent = function (event) {
    const before = window.event;
    window.event = event;
    try {
      return dispatchEvent.call(this, event);
    } finally {
      window.event = before;
    }
  };
}

/** happy-dom clicks the control of a label, but does not give it the focus. */
function labels(window) {
  const { HTMLElement, HTMLLabelElement } = window;
  const { dispatchEvent } = HTMLElement.prototype;
  HTMLLabelElement.prototype.dispatchEvent = function (event) {
    const goesOn = dispatchEvent.call(this, event);
    const { control } = this;
    if (event.type !== "click" || event.eventPhase < 2) return goesOn;
    if (event.defaultPrevented || !control) return goesOn;
    // Not for a press on the control itself, or on a link in the label.
    const active = "a[href],button,input,label,select,textarea";
    const pressed = outward(event.composedPath()[0]);
    if (pressed.find((each) => each.matches(active)) !== this) return goesOn;
    if (isFocusable(control) && look(window).isShown(control)) control.focus();
    control.click();
    return goesOn;
  };
}

/** What has the focus, also in open shadow roots. */
export function deepActive({ activeElement }) {
  let element = activeElement;
  while (element?.shadowRoot?.activeElement) {
    element = element.shadowRoot.activeElement;
  }
  return element;
}

/** What a click or an opening dialog gives the focus to. */
export const isFocusable = (element) =>
  element.matches(
    "button,summary,input:not([type=hidden]),select,textarea,a[href],[tabindex],[contenteditable]:not([contenteditable=false])",
  ) && !disabled(element);

const opened = new WeakMap();
/**
 * The `modals` of a page, the newest last, and the file fields whose `choosers`
 * wait for an answer, each with whether it was on the page.
 */
export const openOf = (window) => opened.get(window);

/**
 * happy-dom only marks a dialog as open. In a browser it also gets the focus,
 * gives it back when it closes, and keeps people away from what is behind it.
 * And a press on a file field opens a chooser.
 */
function opens(window) {
  const { document, HTMLDialogElement, HTMLInputElement } = window;
  const modals = new Set();
  const choosers = new Map();
  let visit = 0;
  opened.set(window, { modals, choosers });

  const dialog = HTMLDialogElement.prototype;
  const before = new WeakMap();
  const open = (run, isModal) =>
    function () {
      if (this.open && modals.has(this) === isModal) return;
      if (this.open || (isModal && !this.isConnected)) {
        const why = this.open ? "open already" : "not on the page";
        throw new DOMException(`The dialog is ${why}`, "InvalidStateError");
      }
      run.call(this);
      before.set(this, deepActive(document));
      if (isModal) modals.add(this);
      const { isShown } = look(window);
      const fields = [...inside(this)].filter(
        (each) => isFocusable(each) && isShown(each),
      );
      const first = fields.find((each) => each.hasAttribute("autofocus"));
      (first ?? fields[0] ?? this).focus();
    };
  dialog.showModal = open(dialog.showModal, true);
  dialog.show = open(dialog.show, false);
  dialog.close = function (value) {
    if (!this.open) return;
    const hasFocus = () => {
      const active = deepActive(document);
      return !!active && outward(active).includes(this);
    };
    const had = hasFocus();
    if (modals.delete(this) || had) {
      before.get(this)?.focus();
      if (hasFocus()) deepActive(document).blur();
    }
    this.open = false;
    if (value !== undefined) this.returnValue = value;
    // After what runs now, as in a browser, but not when the page has gone.
    const now = visit;
    later(() => {
      if (now === visit) this.dispatchEvent(new window.Event("close"));
    });
  };
  dialog.requestClose = function (value) {
    const cancel = new window.Event("cancel", { cancelable: true });
    if (this.open && this.dispatchEvent(cancel)) this.close(value);
  };

  const input = HTMLInputElement.prototype;
  const { dispatchEvent } = input;
  input.dispatchEvent = function (event) {
    const isNew = event.type === "click" && event.eventPhase === 0;
    const goesOn = dispatchEvent.call(this, event);
    if (isNew && this.type === "file" && !disabled(this)) {
      if (!event.defaultPrevented) choosers.set(this, this.isConnected);
    }
    return goesOn;
  };
  return () => {
    visit++;
    modals.clear();
    choosers.clear();
  };
}

const writable = new Set([
  "text/plain",
  "text/html",
  "image/png",
  "image/svg+xml",
]);

/**
 * For what is no `Blob` of its own, happy-dom makes one from inner bytes, which
 * a `Blob` of Node lacks. This item always gives a `Blob` of Node.
 */
function clipboardItem(window, { PropertySymbol }) {
  return class ClipboardItem extends window.ClipboardItem {
    static supports(type) {
      return writable.has(type) || type.startsWith("web ");
    }
    #data;
    constructor(data, options) {
      if (!Object.keys(data).length) throw new TypeError("The item is empty");
      super(data, options);
      this.#data = data;
    }
    async getType(type) {
      if (!this.types.includes(type)) {
        throw new DOMException(`The item has no ${type}`, "NotFoundError");
      }
      const value = await this.#data[type];
      if (value instanceof Blob) return value;
      // Text, or a `Blob` of happy-dom, as `writeText` makes.
      return new Blob([value[PropertySymbol.buffer] ?? value], { type });
    }
  };
}

/** Rejects as `write` does in a browser if an item holds what fails. */
async function contentOf(items) {
  for (const item of items) {
    for (const type of item.types) await item.getType(type);
  }
}

/**
 * What was copied or permitted is private to happy-dom. So the methods of the
 * object of `navigator`, which a module may hold, ask another one. Returns what
 * makes that other one anew. Nothing is written to the object or `navigator`: a
 * test may have put its own there, which `t.mock` takes away only later.
 */
function renewable(window, name, object, methods) {
  const Base = window[name];
  let behind = new Base(window);
  // The classes of happy-dom are those of all its pages; this one is this one's.
  const Own = class extends Base {};
  for (const method of methods) {
    const run = Base.prototype[method];
    Own.prototype[method] = async function (...args) {
      if (method === "write") await contentOf(args[0]);
      try {
        return await run.apply(behind, args);
      } catch (error) {
        // happy-dom refuses what is not permitted without this name.
        throw error instanceof DOMException && error.name === "Error"
          ? new DOMException(error.message, "NotAllowedError")
          : error;
      }
    };
  }
  Object.setPrototypeOf(object, Own.prototype);
  window[name] = Own;
  return () => {
    behind = new Base(window);
  };
}

/** The clipboard and permissions of the page, and what empties them. */
function navigatorState(window) {
  const { clipboard, permissions } = window.navigator;
  const renew = [
    renewable(window, "Clipboard", clipboard, [
      "read",
      "readText",
      "write",
      "writeText",
    ]),
    renewable(window, "Permissions", permissions, ["query"]),
  ];
  return {
    objects: [clipboard, permissions],
    empty: () => renew.forEach((anew) => anew()),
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
  window.ClipboardItem = clipboardItem(window, dom);
  submitEvents(window);
  downloads(window);
  decodePictures(window);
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

/** What changes while a page goes away is reported to nobody, as in a browser. */
function quietObservers(window, isOpen) {
  window.MutationObserver = class MutationObserver extends (
    window.MutationObserver
  ) {
    constructor(callback) {
      const report = (...args) => {
        if (isOpen()) callback(...args);
      };
      super(typeof callback === "function" ? report : callback);
    }
  };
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
function pageState(window, dom, navigatorObjects) {
  const { PropertySymbol, WindowBrowserContext } = dom;
  const { document, happyDOM, location } = window;
  // Taken now: a test can put its own in the place of these, and `t.mock` does
  // so until after the workspace is disposed.
  const { history, scrollTo } = window;
  const { replaceState } = history;
  const selection = window.getSelection();
  const clearStorage = [window.localStorage, window.sessionStorage].map(
    (storage) => storage.clear.bind(storage),
  );
  const address = location.href;
  const viewport = {
    width: window.innerWidth,
    height: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio,
  };
  const { device, navigator } = structuredClone(happyDOM.settings);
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
    ...navigatorObjects.objects,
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
      selection.removeAllRanges();
      scrollTo.call(window, 0, 0);
      for (const element of lasting) element.scrollTop = element.scrollLeft = 0;
      for (const clear of clearStorage) clear();
      const context = new WindowBrowserContext(window);
      context.getBrowserContext().cookieContainer.clearCookies();
      navigatorObjects.empty();
      Object.assign(happyDOM.settings.device, device);
      Object.assign(happyDOM.settings.navigator, navigator);
      happyDOM.setViewport(viewport);
      context.getBrowserFrame()[PropertySymbol.history].clear();
      happyDOM.setURL(address);
      replaceState.call(history, null, "");
    },
  };
}

async function create(checkout) {
  const dom = await happyDOM(checkout);
  const window = new dom.Window({ url: "https://kit.example.test" });
  shareClasses(window, dom);
  reportErrors(window, dom);
  keepScheduling(window);
  quietObservers(window, () => before);
  // Before the globals are noted, as these replace classes.
  const navigatorObjects = navigatorState(window);
  const forgetOpened = opens(window);
  fillGaps(window, dom, openOf(window).modals, disabled);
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
  currentEvent(window);
  labels(window);
  const state = pageState(window, dom, navigatorObjects);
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
      forgetOpened();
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
