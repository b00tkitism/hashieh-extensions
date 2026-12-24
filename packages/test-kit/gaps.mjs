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
  define(HTMLInputElement.prototype, {
    webkitdirectory: boolean("webkitdirectory"),
  });
  const { get: ownLabel } = Object.getOwnPropertyDescriptor(
    HTMLOptionElement.prototype,
    "label",
  ) ?? { get: undefined };
  define(HTMLOptionElement.prototype, {
    label: [
      function () {
        return this.getAttribute("label") ?? ownLabel?.call(this) ?? this.text;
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

/** By name: whether an element is so. happy-dom takes these for never true. */
const states = (modals, disabled, customElements) => ({
  "any-link": (element) => element.matches("a[href],area[href]"),
  checked: (element) =>
    element.tagName === "OPTION" ? element.selected : !!element.checked,
  defined: ({ localName }) =>
    !localName.includes("-") || !!customElements.get(localName),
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
  "focus-within": (element) => {
    let active = element.ownerDocument.activeElement;
    // Its own focus counts, and that in a shadow root which is in it.
    while (active && active !== element.ownerDocument.body) {
      if (element.contains(active)) return true;
      active = active.shadowRoot?.activeElement;
    }
    return false;
  },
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
const readable = (selector) =>
  selector
    .replace(
      /(["'])((?:(?!\1)[^\\]|\\.)*)\1/gs,
      (_, quote, inner) =>
        quote +
        inner.replace(
          /\\([\\"'])/g,
          (_, each) => `\\${each.charCodeAt(0).toString(16)} `,
        ) +
        quote,
    )
    .replace(
      /([#.])((?:[\w\u00a0-\uffff-]|\\[\da-f]{1,6}\s?|\\.)+)(?=[^"'\]]*(?:$|[\s[:>+~,.#()]))/gi,
      (all, kind, name) =>
        /\\[\da-f]/i.test(name)
          ? `[${kind === "#" ? "id" : "class~"}="${name}"]`
          : all,
    );

function selectors({ customElements }, dom, modals, disabled) {
  const { PropertySymbol, QuerySelector, SelectorItem, SelectorParser } = dom;
  const known = new Map(
    Object.entries(states(modals, disabled, customElements)),
  );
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
  // happy-dom remembers an answer until the tree or an attribute changes, and
  // these also change with what is typed, chosen or defined.
  const changes =
    /:(checked|defined|disabled|enabled|focus-within|indeterminate|invalid|modal|placeholder-shown|valid)/;
  for (const method of ["matches", "querySelector", "querySelectorAll"]) {
    const run = QuerySelector[method];
    QuerySelector[method] = function (node, selector, ...rest) {
      const found = run.call(this, node, selector, ...rest);
      if (changes.test(selector))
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
  selectors(window, dom, modals, disabled);
  styles(window, dom);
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
