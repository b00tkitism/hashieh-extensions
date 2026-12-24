// Where happy-dom does something else than a browser and does not say so: code
// of a plugin would go on with a wrong answer. What it only lacks throws there,
// and the README lists it. kit-compare.mjs runs all of this in Chromium too.

/** Defines properties on a prototype, as a browser has them. */
function define(prototype, properties) {
  for (const [name, [get, set]] of Object.entries(properties)) {
    Object.defineProperty(prototype, name, {
      configurable: true,
      enumerable: true,
      get,
      set,
    });
  }
}

const boolean = (attribute) => [
  function () {
    return this.hasAttribute(attribute);
  },
  function (value) {
    this.toggleAttribute(attribute, !!value);
  },
];
const text = (attribute) => [
  function () {
    return this.getAttribute(attribute) ?? "";
  },
  function (value) {
    this.setAttribute(attribute, value);
  },
];
/** Without the attribute it is `null`, and `null` takes the attribute away. */
const nullable = (attribute) => [
  function () {
    return this.getAttribute(attribute);
  },
  function (value) {
    if (value == null) this.removeAttribute(attribute);
    else this.setAttribute(attribute, value);
  },
];
/** The nearest element that says so decides, and without one it is true. */
const inherited = (attribute, yes, no) => [
  function () {
    const near = this.closest(`[${attribute}]`)?.getAttribute(attribute);
    return near?.toLowerCase() !== no;
  },
  function (value) {
    this.setAttribute(attribute, value ? yes : no);
  },
];

const aria =
  "Atomic AutoComplete BrailleLabel BrailleRoleDescription Busy Checked ColCount ColIndex ColIndexText ColSpan Current Description Disabled Expanded HasPopup Hidden Invalid KeyShortcuts Label Level Live Modal MultiLine MultiSelectable Orientation Placeholder PosInSet Pressed ReadOnly Relevant Required RoleDescription RowCount RowIndex RowIndexText RowSpan Selected SetSize Sort ValueMax ValueMin ValueNow ValueText";

/** Properties that happy-dom keeps on the object, where no attribute comes. */
function reflect({
  Element,
  HTMLElement,
  HTMLInputElement,
  HTMLOptionElement,
  HTMLSelectElement,
}) {
  define(Element.prototype, {
    role: nullable("role"),
    ...Object.fromEntries(
      aria
        .split(" ")
        .map((name) => [`aria${name}`, nullable(`aria-${name.toLowerCase()}`)]),
    ),
  });
  define(HTMLElement.prototype, {
    accessKey: text("accesskey"),
    autocapitalize: text("autocapitalize"),
    autofocus: boolean("autofocus"),
    draggable: [
      function () {
        const own = this.getAttribute("draggable");
        if (own === "true" || own === "false") return own === "true";
        return this.matches("img,a[href]");
      },
      function (value) {
        this.setAttribute("draggable", !!value);
      },
    ],
    enterKeyHint: text("enterkeyhint"),
    inputMode: text("inputmode"),
    spellcheck: inherited("spellcheck", "true", "false"),
    translate: inherited("translate", "yes", "no"),
  });
  const { get, set } = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "contentEditable",
  );
  define(HTMLElement.prototype, {
    // `<div contenteditable>` says yes, and `isContentEditable` asks this.
    contentEditable: [
      function () {
        return this.getAttribute("contenteditable") === ""
          ? "true"
          : get.call(this);
      },
      set,
    ],
  });
  define(HTMLInputElement.prototype, {
    webkitdirectory: boolean("webkitdirectory"),
  });
  define(HTMLOptionElement.prototype, {
    label: [
      function () {
        return this.getAttribute("label") || this.text;
      },
      text("label")[1],
    ],
  });
  define(HTMLSelectElement.prototype, {
    size: [
      function () {
        return Number(this.getAttribute("size")) || 0;
      },
      text("size")[1],
    ],
  });
}

const typed =
  /^(date|datetime-local|email|month|number|password|search|tel|text|time|url|week)$/;
const isWritable = (element) =>
  element.matches("input,textarea")
    ? (element.tagName === "TEXTAREA" || typed.test(element.type)) &&
      !element.readOnly &&
      !element.matches(":disabled")
    : !!element.isContentEditable;
/** Right to left, also by the first letter for `dir="auto"`. */
function direction(element) {
  const near = element.closest('[dir="rtl" i],[dir="ltr" i],[dir="auto" i]');
  const dir = near?.getAttribute("dir").toLowerCase();
  if (dir !== "auto") return dir ?? "ltr";
  const [letter] = near.textContent.match(/\p{L}/u) ?? [""];
  return /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(letter) ? "rtl" : "ltr";
}
const listed = "button,input,select,textarea";
const isChecked = (element) =>
  !!element.willValidate && !element.matches(":disabled");

/** What has the focus, with the hosts of the shadow roots that it is in. */
function focused({ ownerDocument: { activeElement, body } }) {
  const found = [];
  for (let each = activeElement; each && each !== body; ) {
    found.push(each);
    each = each.shadowRoot?.activeElement;
  }
  return found;
}
/** By name: whether an element is so. happy-dom takes these for never true. */
const states = (modals, disabled) => ({
  "any-link": (element) => element.matches("a[href],area[href]"),
  checked: (element) =>
    element.tagName === "OPTION" ? element.selected : !!element.checked,
  // Another window has its own.
  defined: ({ localName, ownerDocument }) =>
    !localName.includes("-") ||
    !!ownerDocument.defaultView?.customElements.get(localName),
  dir: (element, wanted) => direction(element) === wanted.trim(),
  disabled: (element) =>
    element.tagName === "OPTION"
      ? element.disabled || !!element.closest("optgroup[disabled]")
      : element.matches("optgroup[disabled]") || disabled(element),
  empty: ({ childNodes }) =>
    [...childNodes].every(({ nodeType, data }) =>
      nodeType === 3 ? !data : nodeType !== 1,
    ),
  enabled: (element) =>
    element.matches(`${listed},fieldset,option,optgroup`) &&
    !element.matches(":disabled"),
  focus: (element) => focused(element).includes(element),
  "focus-visible": (element) => focused(element).includes(element),
  "focus-within": (element) =>
    focused(element).some((each) => element.contains(each)),
  indeterminate: (element) => !!element.indeterminate,
  invalid: (element) =>
    element.tagName === "FORM"
      ? [...element.elements].some((each) => each.matches(":invalid"))
      : isChecked(element) && !element.validity.valid,
  lang: (element, wanted) => {
    const own = element.closest("[lang]")?.getAttribute("lang").toLowerCase();
    return wanted
      .split(",")
      .map((each) => each.replace(/["'\s]/g, "").toLowerCase())
      .some((each) => own === each || !!own?.startsWith(`${each}-`));
  },
  link: (element) => element.matches("a[href],area[href]"),
  modal: (element) =>
    modals.has(element) && element.open && element.isConnected,
  open: (element) => element.matches("dialog[open],details[open]"),
  optional: (element) => element.matches(listed) && !element.required,
  "placeholder-shown": (element) =>
    element.matches("input[placeholder],textarea[placeholder]") &&
    !element.value,
  "read-only": (element) => !isWritable(element),
  "read-write": isWritable,
  required: (element) => element.matches(listed) && !!element.required,
  valid: (element) =>
    element.tagName === "FORM"
      ? !element.matches(":invalid")
      : isChecked(element) && element.validity.valid,
});

/**
 * What an escape sequence stands for is known to happy-dom only in quotes, and a
 * quote not even there. `CSS.escape` makes them, for each id with a digit first.
 */
function readable(selector) {
  const hex = (name) =>
    name.replace(
      /\\([\\"'])/g,
      (_, each) => `\\${each.charCodeAt(0).toString(16)} `,
    );
  return selector.replace(
    /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[#.](?:[\w\u00a0-\uffff-]|\\[\da-f]{1,6}\s?|\\.)+/gis,
    (part) => {
      const [first] = part;
      if (/["']/.test(first)) return first + hex(part.slice(1, -1)) + first;
      if (!/\\[\da-f]/i.test(part)) return part;
      return `[${first === "#" ? "id" : "class~"}="${hex(part.slice(1))}"]`;
    },
  );
}

// happy-dom remembers an answer until an element near to it changes, and these
// also change with one further away, or with what is typed, chosen or defined.
const changing =
  /:(checked|defined|disabled|empty|enabled|first|focus|has|indeterminate|invalid|last|modal|nth|only|placeholder-shown|valid)/;

function selectors(dom, modals, disabled) {
  const { PropertySymbol, QuerySelector, SelectorItem, SelectorParser } = dom;
  const known = new Map(Object.entries(states(modals, disabled)));
  const { matchPseudoItem } = SelectorItem.prototype;
  SelectorItem.prototype.matchPseudoItem = function (scope, node, ...rest) {
    // A form or a `<select>` has two objects, and only this one is in the page.
    const element = node[PropertySymbol.proxy] ?? node;
    const [, { name, arguments: value }] = rest;
    const is = known.get(name);
    if (!is) return matchPseudoItem.call(this, scope, element, ...rest);
    return is(element, value ?? "") ? { priorityWeight: 10 } : null;
  };
  const { getSelectorGroupsUncached: parse } = SelectorParser.prototype;
  SelectorParser.prototype.getSelectorGroupsUncached = function (selector) {
    return parse.call(this, readable(selector));
  };
  for (const method of ["matches", "querySelector", "querySelectorAll"]) {
    const run = QuerySelector[method];
    QuerySelector[method] = function (node, selector, ...rest) {
      const found = run.call(this, node, selector, ...rest);
      if (
        changing.test(selector) ||
        // Nor does it see one that comes directly in front.
        (method === "matches" &&
          selector.includes("+") &&
          isAbout(selector, node))
      )
        node[PropertySymbol.cache][method].delete(selector);
      return found;
    };
  }
}

// What a browser's own style sheet says, before any other rule.
const basic = `
  :where([hidden]), :where(dialog:not([open])) { display: none; }
  :where([dir]:dir(rtl)) { direction: rtl; }
  :where([dir]:dir(ltr)) { direction: ltr; }
`;
// What a computed style says where no rule does.
const initial = {
  direction: "ltr",
  display: "inline",
  opacity: "1",
  position: "static",
  visibility: "visible",
};

function styles(window, { CSSComputedStyle }) {
  const sheet = new window.CSSStyleSheet();
  sheet.replaceSync(basic);
  const { getStyleSheets } = CSSComputedStyle.prototype;
  CSSComputedStyle.prototype.getStyleSheets = function (root) {
    return [sheet, ...getStyleSheets.call(this, root)];
  };

  const { getComputedStyle } = window;
  const whole = new WeakMap();
  window.getComputedStyle = (element, ...rest) => {
    const style = getComputedStyle.call(window, element, ...rest);
    if (whole.has(style)) return whole.get(style);
    const getPropertyValue = (name) => {
      const value = style.getPropertyValue(name);
      if (value || !element.isConnected) return value;
      if (/^overflow-[xy]$/.test(name)) {
        const [x = "visible", y = x] = style.overflow.match(/[a-z]+/g) ?? [];
        return name === "overflow-x" ? x : y;
      }
      if (!name.startsWith("--")) return initial[name] ?? "";
      const parent = element.parentElement ?? element.parentNode.host;
      return parent
        ? window.getComputedStyle(parent).getPropertyValue(name)
        : "";
    };
    const dashed = (key) => key.replace(/[A-Z]/g, "-$&").toLowerCase();
    const read = new Proxy(style, {
      get(_, key) {
        if (key === "getPropertyValue") return getPropertyValue;
        const value = style[key];
        if (typeof value === "function") return value.bind(style);
        return value === "" ? getPropertyValue(dashed(key)) : value;
      },
    });
    whole.set(style, read);
    return read;
  };
}

/** What is left of a selector without all that is in brackets or quotes. */
export function outside(selector) {
  let rest = selector.replace(/"[^"]*"|'[^']*'/g, "");
  for (let before; before !== rest; ) {
    before = rest;
    rest = rest.replace(/\([^()]*\)|\[[^[\]]*\]/g, "");
  }
  return rest;
}

/** Whether its answer can change with more than an element and those it is in. */
const isByOthers = (selector) =>
  /[+~]/.test(selector) || changing.test(selector);
/** By selector: what an element must have itself, for each of its parts. */
const subjects = new Map();
function subjectsOf(selector) {
  if (!subjects.has(selector)) {
    const parts = () =>
      outside(selector)
        .split(",")
        .map((each) => {
          const own = each.trim().match(/[^\s>+~]*$/)[0];
          return {
            tag: own.match(/^[a-z][\w-]*/i)?.[0].toLowerCase(),
            classes: [...own.matchAll(/\.([^.#:]+)/g)].map(([, name]) => name),
          };
        });
    const all = selector.includes("\\") ? [{ classes: [] }] : parts();
    subjects.set(selector, isByOthers(selector) ? all : []);
  }
  return subjects.get(selector);
}
/** Whether it can fit this element at all, as long as that has these classes. */
const isAbout = (selector, { classList, localName }) =>
  subjectsOf(selector).some(
    ({ tag, classes }) =>
      (!tag || tag === localName?.toLowerCase()) &&
      classes.every((name) => classList?.contains(name)),
  );

/**
 * happy-dom keeps a computed style until the element changes, or one it is in.
 * With `:checked ~ .more`, `.on + .menu` or `:has()` it depends on others too. So
 * for each element the answers to such selectors are kept with its style, and
 * after any change they are asked again: another answer, and the style goes.
 */
function followOthers(window, dom) {
  const { CSSComputedStyle, PropertySymbol, QuerySelector } = dom;
  const { cache, clearCache, proxy } = PropertySymbol;
  let changes = 0;
  /** Has a method, or the setter of a property, count as a change. */
  const count = (type, ...names) => {
    for (const name of names) {
      let owner = type.prototype;
      while (!Object.hasOwn(owner, name)) owner = Object.getPrototypeOf(owner);
      const was = Object.getOwnPropertyDescriptor(owner, name);
      const kind = was.set ? "set" : "value";
      const run = was[kind];
      const counted = function (...values) {
        changes++;
        return run.apply(this, values);
      };
      Object.defineProperty(owner, name, { ...was, [kind]: counted });
    }
  };
  const clear = window.Node.prototype[clearCache];
  // All that is in the tree or an attribute, the focus, and `checked`.
  count(window.Node, clearCache);
  count(window.HTMLInputElement, "value", "indeterminate", "files");
  count(window.HTMLTextAreaElement, "value");
  count(window.HTMLSelectElement, "value", "selectedIndex");
  count(window.HTMLOptionElement, "selected");
  count(window.HTMLFormElement, "reset");
  count(window.CustomElementRegistry, "define");
  for (const type of ["Button", "Input", "Select", "TextArea"]) {
    count(window[`HTML${type}Element`], "setCustomValidity");
  }

  const { matches } = QuerySelector;
  const { getComputedStyle } = CSSComputedStyle.prototype;
  const ask = (...args) =>
    matches.apply(QuerySelector, args)?.priorityWeight ?? null;
  const answers = new WeakMap();
  const checked = new WeakMap();
  let isComputing = false;
  QuerySelector.matches = function (node, selector, ...rest) {
    if (!isComputing || !isAbout(selector, node)) {
      return matches.call(this, node, selector, ...rest);
    }
    // To answer, others can be asked, and those are not about a style.
    isComputing = false;
    try {
      const found = matches.call(this, node, selector, ...rest);
      const element = node[proxy] ?? node;
      if (!answers.has(element)) answers.set(element, new Map());
      const answer = [found?.priorityWeight ?? null, ...rest];
      answers.get(element).set(selector, answer);
      return found;
    } finally {
      isComputing = true;
    }
  };
  function check(node) {
    const element = node[proxy] ?? node;
    if (checked.get(element) === changes) return;
    checked.set(element, changes);
    // From the outside in, as these forget what is in them.
    const parent = element.parentNode ?? element.host;
    if (parent) check(parent);
    if (!element[cache].computedStyle?.result) answers.delete(element);
    for (const [selector, [was, ...rest]] of answers.get(element) ?? []) {
      if (ask(element, selector, ...rest) === was) continue;
      answers.delete(element);
      clear.call(element);
      return;
    }
  }
  CSSComputedStyle.prototype.getComputedStyle = function () {
    check(this.element);
    const before = isComputing;
    isComputing = true;
    try {
      return getComputedStyle.call(this);
    } finally {
      isComputing = before;
    }
  };
}

function events(window) {
  const { DataTransfer, Event, InputEvent, MouseEvent, UIEvent } = window;
  // No event of a script is trusted, and the kit is one.
  define(Event.prototype, { isTrusted: [() => false] });
  define(MouseEvent.prototype, {
    x: [
      function () {
        return this.clientX;
      },
    ],
    y: [
      function () {
        return this.clientY;
      },
    ],
  });
  MouseEvent.prototype.getModifierState = function (key) {
    const name = { Control: "ctrl", Shift: "shift", Alt: "alt", Meta: "meta" };
    return !!this[`${name[key]}Key`];
  };
  InputEvent.prototype.getTargetRanges = () => [];
  // To happy-dom these are `Event`, which drops what they are about.
  window.CompositionEvent = class CompositionEvent extends UIEvent {
    constructor(type, init) {
      super(type, init);
      this.data = init?.data ?? "";
    }
  };
  window.DragEvent = class DragEvent extends MouseEvent {
    constructor(type, init) {
      super(type, init);
      this.dataTransfer = init?.dataTransfer ?? null;
    }
  };
  const kindOf = (format) => {
    const name = String(format).toLowerCase();
    return { text: "text/plain", url: "text/uri-list" }[name] ?? name;
  };
  Object.assign(DataTransfer.prototype, {
    clearData(format) {
      for (let index = this.items.length; index--; ) {
        const { kind, type } = this.items[index];
        const isAsked = format === undefined || type === kindOf(format);
        if (kind !== "file" && isAsked) this.items.remove(index);
      }
    },
    setData(format, data) {
      this.clearData(format);
      this.items.add(String(data), kindOf(format));
    },
    setDragImage() {},
  });
  define(DataTransfer.prototype, {
    types: [
      function () {
        const items = [...this.items];
        const files = items.some(({ kind }) => kind === "file");
        return items
          .filter(({ kind }) => kind !== "file")
          .map(({ type }) => type)
          .concat(files ? "Files" : []);
      },
    ],
  });
}

export function fillGaps(window, dom, modals, disabled) {
  reflect(window);
  selectors(dom, modals, disabled);
  styles(window, dom);
  followOthers(window, dom);
  events(window);
  define(window.Selection.prototype, {
    direction: [
      function () {
        if (this.isCollapsed) return "none";
        const { startContainer, startOffset } = this.getRangeAt(0);
        return this.anchorNode === startContainer &&
          this.anchorOffset === startOffset
          ? "forward"
          : "backward";
      },
    ],
  });
  window.isSecureContext = true;
}
