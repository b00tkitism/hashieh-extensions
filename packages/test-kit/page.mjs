// What a person finds on the page: what is drawn, what it says, and what each
// control is called. All of it goes along the tree as it is drawn, in which an
// element is in the slot that shows it, and a shadow root in its host.
import { computeAccessibleName, getRole } from "dom-accessibility-api";

import { openOf } from "./dom.mjs";

const squeezed = (value) => value.replace(/\s+/g, " ").trim();

/** The slot that shows it, which happy-dom does not tell. */
const slotOf = (node, { shadowRoot }) => {
  const name = node.getAttribute("slot") ?? "";
  return [...shadowRoot.querySelectorAll("slot")].find(
    (slot) => (slot.getAttribute("name") ?? "") === name,
  );
};

/** What an element is drawn in, if anything. */
function around(element) {
  const parent = element.parentNode;
  if (!parent || parent.nodeType === 9) return undefined;
  if (parent.nodeType === 11) return parent.host;
  return parent.shadowRoot ? slotOf(element, parent) : parent;
}

/** An element and all that it is drawn in, from the inside out. */
export function outward(element) {
  const found = [];
  for (let each = element; each; each = around(each)) found.push(each);
  return found;
}

/** What is drawn in it, in its order. */
function drawnIn(element) {
  if (element.shadowRoot) return [...element.shadowRoot.childNodes];
  const slotted = element.tagName === "SLOT" ? element.assignedNodes() : [];
  return [...(slotted.length ? slotted : element.childNodes)];
}

/** The elements in it, also in open shadow roots, in their order. */
export function* inside(root) {
  for (const element of root.querySelectorAll("*")) {
    yield element;
    if (element.shadowRoot) yield* inside(element.shadowRoot);
  }
}

// Styles that take something away. happy-dom needs milliseconds to compute the
// style of one element, so only those that such a rule is about are asked.
const takesAway = /none|hidden|collapse|pointer-events|var\(/;
const known = new WeakMap();
function hides(rule) {
  if (!known.has(rule)) {
    const { display, visibility, pointerEvents } = rule.style ?? {};
    known.set(
      rule,
      !!pointerEvents || takesAway.test(`${display} ${visibility}`),
    );
  }
  return known.get(rule);
}
const hiding = ({ cssRules }) =>
  [...cssRules].flatMap((rule) => {
    if (rule.cssRules?.length) return hiding(rule);
    return rule.selectorText && hides(rule) ? [rule.selectorText] : [];
  });

/** Whether a selector can fit, by the classes that are on the page at all. */
function canFit(selector, classes) {
  if (selector.includes("\\")) return true;
  // What is in brackets can also be one of several, or what must not be there.
  let rest = selector.replace(/"[^"]*"|'[^']*'/g, "");
  for (let before; before !== rest; ) {
    before = rest;
    rest = rest.replace(/\([^()]*\)|\[[^[\]]*\]/g, "");
  }
  return rest
    .split(",")
    .some((each) =>
      (each.match(/\.[^\s.#:>+~*]+/g) ?? []).every((name) =>
        classes.has(name.slice(1)),
      ),
    );
}
/** Whether such a rule is about an element of this root. */
function hiddenByRules(root) {
  const selectors = [...root.querySelectorAll("style,link[rel=stylesheet]")]
    .flatMap(({ sheet }) => sheet ?? [])
    .concat(root.adoptedStyleSheets ?? [])
    .flatMap(hiding);
  const attempt = (run) => {
    try {
      return run();
    } catch {
      return undefined; // One that happy-dom does not know, and does not apply.
    }
  };
  let asked = 0;
  let all;
  return (element) => {
    // For a few elements, a search of the page takes longer.
    if (++asked < 50) {
      return selectors.some((each) => attempt(() => element.matches(each)));
    }
    if (!all) {
      const classes = new Set(
        [...root.querySelectorAll("[class]")].flatMap((each) =>
          each.getAttribute("class").split(/\s+/),
        ),
      );
      all = new Set(
        selectors
          .filter((each) => canFit(each, classes))
          .flatMap((each) => [
            ...(attempt(() => root.querySelectorAll(each)) ?? []),
          ]),
      );
    }
    return all.has(element);
  };
}

const usual = { visibility: "visible", pointerEvents: "" };
const block = /^(D[DLT]|DIV|FIELDSET|FORM|H\d|LI|OL|P|SECTION|T[DHR]|UL)$/;

/** The dialog of an editor that keeps people away from the rest, if any. */
export const topModal = (window, body) =>
  [...openOf(window).modals].findLast(
    (each) => each.open && outward(each).includes(body),
  );

/** The page as it is now. Ask for a new one after anything can have changed. */
export function look(window) {
  const roots = new Map();
  const mayHide = (element) => {
    const root = element.getRootNode();
    if (!roots.has(root)) roots.set(root, hiddenByRules(root));
    return (
      roots.get(root)(element) ||
      element.hidden ||
      // Its own styles can be about `:host`.
      !!element.shadowRoot ||
      takesAway.test(element.getAttribute("style") ?? "")
    );
  };
  const styleOf = (element) =>
    mayHide(element) ? window.getComputedStyle(element) : usual;

  /** Whether it is not drawn, whatever it is in. */
  function isClosed(element) {
    const { tagName } = element;
    const { display } = styleOf(element);
    // `display: flex` in a style sheet wins over the attribute.
    if (display === "none" || (element.hidden && !/flex|grid/.test(display))) {
      return true;
    }
    if (/^(DATALIST|HEAD|SCRIPT|STYLE|TEMPLATE)$/.test(tagName)) return true;
    if (tagName === "DIALOG" && !element.open) return true;
    // happy-dom has nothing that opens one.
    if (element.hasAttribute("popover")) return true;
    const parent = element.parentNode;
    if (parent?.tagName === "SLOT") return parent.assignedNodes().length > 0;
    return (
      parent?.tagName === "DETAILS" &&
      !parent.open &&
      element !== [...parent.children].find((each) => each.matches("summary"))
    );
  }

  /** `visibility` goes on to what is inside, which can take it back. */
  const isVisible = (element, path) =>
    !path.some(mayHide) ||
    (window.getComputedStyle(element).visibility !== "hidden" &&
      path.every((each, index) => {
        const slot = path[index + 1];
        return (
          slot?.tagName !== "SLOT" ||
          slot === each.parentNode ||
          window.getComputedStyle(slot).visibility !== "hidden"
        );
      }));

  function isShown(element) {
    const path = outward(element);
    return (
      path.at(-1) === window.document.documentElement &&
      !path.some(isClosed) &&
      isVisible(element, path)
    );
  }

  /** Whether a person can press it: nothing that is open keeps them away. */
  function canReach(element, body) {
    const path = outward(element);
    const modal = topModal(window, body);
    return (
      isShown(element) &&
      !path.some((each) => each.hasAttribute("inert")) &&
      (!modal || path.includes(modal)) &&
      !letsThrough(path)
    );
  }
  /** The nearest that says so decides whether the pointer goes through it. */
  const letsThrough = (path) =>
    path.map((each) => styleOf(each).pointerEvents).find(Boolean) === "none";

  /** What it says to somebody who looks at it. */
  function textOf(element) {
    const read = (node, within) => {
      if (node.nodeType === 3) return within.shown ? node.data : "";
      if (node.nodeType !== 1 || isClosed(node)) return "";
      const doubt = within.doubt || mayHide(node);
      const shown = !doubt || isVisible(node, outward(node));
      return all(node, { doubt, shown });
    };
    const all = (node, within) =>
      drawnIn(node)
        .map((each) => read(each, within))
        .join("");
    return squeezed(all(element, { doubt: false, shown: true }));
  }

  /** Labels by what they are for. happy-dom searches the page for each. */
  const labels = new Map();
  function labelsOf(element) {
    const root = element.getRootNode();
    if (!labels.has(root)) {
      const found = new Map();
      for (const label of root.querySelectorAll("label")) {
        const { control } = label;
        found.set(control, [...(found.get(control) ?? []), label]);
      }
      labels.set(root, found);
    }
    return labels.get(root).get(element) ?? [];
  }
  /** What a computed name needs of a style. */
  const getComputedStyle = (element) => ({
    getPropertyValue: (name) =>
      name === "display" && isClosed(element)
        ? "none"
        : (styleOf(element)[name] ??
          (block.test(element.tagName) ? "block" : "inline")),
  });

  /** What a screen reader calls it, also while it is hidden. */
  function nameOf(element) {
    const isField = "labels" in element && element.tagName !== "BUTTON";
    if ("labels" in element) {
      Object.defineProperty(element, "labels", {
        configurable: true,
        value: labelsOf(element),
      });
    }
    const compute = (hidden) =>
      computeAccessibleName(element, {
        getComputedStyle,
        computedStyleSupportsPseudoElements: false,
        hidden,
      });
    try {
      return squeezed(
        compute(false) ||
          compute(true) ||
          (!isField && textOf(element)) ||
          element.getAttribute("placeholder") ||
          element.getAttribute("name") ||
          "",
      );
    } finally {
      delete element.labels;
    }
  }

  /** Where the pointer meets it: the one element that fills it, if any. */
  function middleOf(element) {
    const drawn = drawnIn(element).filter((each) =>
      each.nodeType === 1 ? !isClosed(each) : each.data?.trim(),
    );
    const [only] = drawn;
    if (
      drawn.length !== 1 ||
      only.nodeType !== 1 ||
      styleOf(only).pointerEvents === "none"
    ) {
      return element;
    }
    return only.tagName === "svg" ? only : middleOf(only);
  }

  return { canReach, isShown, labelsOf, middleOf, nameOf, textOf };
}

export { getRole as roleOf };
