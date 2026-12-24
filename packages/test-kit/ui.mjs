// What one editor shows with `dom: true`: the host's own panels, dialogs,
// menus and notices, which a test reads and answers as a person would.
import { disabled, submits } from "./dom.mjs";

const unread = new Set(["SCRIPT", "STYLE", "TEMPLATE"]);

/** What it says, also in open shadow roots, without what is `hidden`. */
function words(node, without) {
  if (node.nodeType === 3) return node.data;
  const inner = (node.shadowRoot ?? node).childNodes;
  const slotted = node.tagName === "SLOT" ? node.assignedNodes() : [];
  return [...(slotted.length ? slotted : inner)]
    .filter(
      (child) =>
        child !== without && !child.hidden && !unread.has(child.tagName),
    )
    .map((child) => words(child, without))
    .join("");
}
const text = (element, without) =>
  words(element, without).replace(/\s+/g, " ").trim();

/** The elements that fit in it, also in open shadow roots, in their order. */
function* inside(root, selector) {
  const fitting = new Set(root.querySelectorAll(selector));
  for (const element of root.querySelectorAll("*")) {
    if (fitting.has(element)) yield element;
    if (element.shadowRoot) yield* inside(element.shadowRoot, selector);
  }
}

const labelOf = (element) =>
  (element.id &&
    [...element.getRootNode().querySelectorAll("label")].find(
      (label) => label.htmlFor === element.id,
    )) ||
  element.closest("label");

/** How a screen reader would name a control. */
function nameOf(element) {
  const label = element.getAttribute("aria-label");
  if (label) return label.trim();
  const labelled = element.getAttribute("aria-labelledby");
  if (labelled) {
    const root = element.getRootNode();
    const names = labelled.split(/\s+/).map((id) => root.getElementById(id));
    return names
      .filter(Boolean)
      .map((each) => text(each))
      .join(" ");
  }
  const own = labelOf(element);
  if (own) return text(own, element);
  return (
    (isButton(element) && element.value) ||
    (element.tagName !== "SELECT" && text(element)) ||
    element.getAttribute("alt") ||
    element.getAttribute("title") ||
    element.getAttribute("placeholder") ||
    element.getAttribute("name") ||
    ""
  );
}

const buttons = ["submit", "button", "reset", "image"];
const isButton = ({ tagName, type }) =>
  tagName === "INPUT" && buttons.includes(type);
const isCheckable = ({ tagName, type }) =>
  tagName === "INPUT" && (type === "checkbox" || type === "radio");

const pressable = [
  ..."button,a[href],summary".split(","),
  ..."button,menuitem,option,tab,checkbox,radio,switch"
    .split(",")
    .map((role) => `[role=${role}]`),
  ...["checkbox", "radio", ...buttons].map((type) => `input[type=${type}]`),
].join(",");
const field =
  "input,textarea,select,[contenteditable]:not([contenteditable=false])";

/** Whether a person can find it there, as far as a page without layout tells. */
function isShown(element, within) {
  if (!element.isConnected) return false;
  const { defaultView } = element.ownerDocument;
  if (defaultView.getComputedStyle(element).visibility === "hidden")
    return false;
  for (let each = element; each && each !== within; ) {
    const parent = each.parentElement ?? each.getRootNode().host;
    if (
      each.hidden ||
      each.hasAttribute("inert") ||
      defaultView.getComputedStyle(each).display === "none" ||
      (parent?.tagName === "DETAILS" &&
        !parent.open &&
        each.tagName !== "SUMMARY")
    ) {
      return false;
    }
    each = parent;
  }
  return true;
}

function find(within, selector, name) {
  const all = [...inside(within, selector)].map((element) => ({
    element,
    own: nameOf(element),
  }));
  let matches = all.filter(({ own }) => own === name);
  if (!matches.length) {
    const wanted = name.toLowerCase();
    matches = all.filter(({ own }) => own.toLowerCase().includes(wanted));
  }
  if (!matches.length) {
    const names = all.map(({ own }) => own).filter(Boolean);
    throw new Error(
      `No "${name}" here. There is: ${names.join(", ") || "nothing"}`,
    );
  }
  const found = matches.find(({ element }) => {
    if (isShown(element, within)) return true;
    // One that is drawn by its label is pressed there.
    const label = isCheckable(element) && labelOf(element);
    return !!label && isShown(label, within);
  });
  if (!found) throw new Error(`"${matches[0].own}" is not shown`);
  const { element, own } = found;
  if (disabled(element)) throw new Error(`"${own}" is disabled`);
  return element;
}

/** Choose an option by its value or its text. Gives whether that is new. */
function choose(select, name, value) {
  const options = [...select.options];
  const option =
    options.find((each) => each.value === value) ??
    options.find((each) => text(each) === value);
  if (!option) {
    throw new Error(
      `"${name}" has no "${value}". There is: ${options.map((each) => text(each)).join(", ") || "nothing"}`,
    );
  }
  if (option.disabled || option.closest("optgroup[disabled]")) {
    throw new Error(`"${value}" of "${name}" is disabled`);
  }
  const before = options.filter((each) => each.selected);
  if (before.length === 1 && before[0] === option) return false;
  select.selectedIndex = options.indexOf(option);
  return true;
}

// Those that keep Enter from submitting a form without a button, if there are
// several.
const typed = new Set(
  "text search tel url email password date month week time datetime-local number".split(
    " ",
  ),
);

/** What Enter does in a browser if no handler prevents it. */
function enter(element, { ctrlKey, altKey, metaKey }) {
  if (element.matches("a[href]")) return element.click();
  if (ctrlKey || altKey || metaKey) return undefined;
  if (element.matches("button,summary") || isButton(element)) {
    return element.click();
  }
  if (element.tagName !== "INPUT" || !element.form) return undefined;
  const fields = [...element.form.elements];
  const button = fields.find(submits);
  // A disabled one keeps the form from being sent, and `click` does nothing.
  if (button) return disabled(button) ? undefined : button.click();
  if (fields.filter(({ type }) => typed.has(type)).length > 1) return undefined;
  return element.form.requestSubmit();
}

/** A click also moves the focus, to what can have it. */
function clickOn(element) {
  if (
    element.matches("button,summary,input,a[href],[tabindex]") &&
    element.getRootNode().activeElement !== element
  ) {
    element.focus();
  }
  element.click();
}

export function createUI(window, body) {
  const press = (within, name) => {
    const target = find(within, pressable, name);
    if (target.getAttribute("aria-disabled") === "true") {
      throw new Error(`"${name}" is disabled`);
    }
    clickOn(target);
  };
  const fill = (within, name, value) => {
    const target = find(within, field, name);
    const { tagName } = target;
    if (isCheckable(target)) {
      if (target.checked === !!value) return;
      if (target.type === "radio" && !value) {
        throw new Error(`Choose another option instead of clearing "${name}"`);
      }
      clickOn(target);
      return;
    }
    if (target.type === "file") {
      throw new Error(`"${name}" takes files. Use chooseFiles`);
    }
    if (isButton(target)) throw new Error(`"${name}" is a button`);
    if (target.readOnly) throw new Error(`"${name}" is read-only`);
    target.focus();
    const tell = (Type, type, init) =>
      target.dispatchEvent(new window[Type](type, { bubbles: true, ...init }));
    if (tagName === "SELECT") {
      if (!choose(target, name, String(value))) return;
      tell("Event", "input", { composed: true });
      tell("Event", "change");
      return;
    }
    const data = String(value);
    const isField = tagName === "INPUT" || tagName === "TEXTAREA";
    if (isField) {
      const { prototype } =
        window[
          tagName === "INPUT" ? "HTMLInputElement" : "HTMLTextAreaElement"
        ];
      const { maxLength } = target;
      // Not `target.value = …`: React puts a setter of its own on the element,
      // and takes what goes through it for no change by the user.
      Object.getOwnPropertyDescriptor(prototype, "value").set.call(
        target,
        maxLength >= 0 ? data.slice(0, maxLength) : data,
      );
    } else {
      target.textContent = data;
    }
    tell("InputEvent", "input", {
      composed: true,
      data,
      inputType: "insertText",
    });
    if (isField) tell("Event", "change");
  };

  const panel = (element) => ({
    element,
    title: element.getAttribute("aria-label") ?? "",
    get text() {
      return text(element.querySelector(".ext-content") ?? element);
    },
    get open() {
      return element.isConnected && element.hasAttribute("open");
    },
    click: (name) => press(element, name),
    fill: (name, value) => fill(element, name, value),
    close() {
      element.querySelector(".ext-close").click();
    },
  });

  const panels = () =>
    [...body.querySelectorAll("dialog")]
      .filter((dialog) => dialog.hasAttribute("open"))
      .map(panel);
  const top = () => {
    const found = panels().at(-1);
    if (!found) throw new Error("No dialog is open");
    return found;
  };
  const notices = () =>
    [...body.querySelectorAll(".ext-toast")].map((element) => ({
      element,
      text: text(element.querySelector(".ext-toast-text") ?? element),
      click: (name) => press(element, name),
    }));

  return {
    /** The element that the editor's panels and notices are in. */
    body,
    /** Open panels and dialogs, the newest last. */
    panels,
    notices,
    /**
     * Answer the file chooser of `ctx.files.pick` or `pickDirectory`, as the
     * user does. No files stands for Cancel.
     */
    async chooseFiles(files = []) {
      const input = await this.waitFor(() =>
        [...body.querySelectorAll("input[type=file]")].at(-1),
      );
      const chosen = [files].flat();
      Object.defineProperty(input, "files", {
        configurable: true,
        value: chosen,
      });
      input.dispatchEvent(
        new window.Event(chosen.length ? "change" : "cancel"),
      );
    },
    /** Press a button, option or checkbox of the newest dialog, else anywhere. */
    click(name) {
      press(panels().at(-1)?.element ?? body, name);
    },
    /** Type into a field of the newest dialog, else anywhere, by its label. */
    fill(name, value) {
      fill(panels().at(-1)?.element ?? body, name, value);
    },
    /**
     * Press a key where the focus is, or in the newest dialog. If no handler
     * prevents it, Enter submits a form or presses the button, and Space
     * presses the button or checkbox.
     */
    press(key, modifiers = {}) {
      const { document } = window;
      const focused = () => {
        let element = document.activeElement;
        while (element?.shadowRoot?.activeElement) {
          element = element.shadowRoot.activeElement;
        }
        return element;
      };
      const target = body.contains(document.activeElement)
        ? focused()
        : top().element;
      const send = (type, to) =>
        to.dispatchEvent(
          new window.KeyboardEvent(type, {
            key,
            bubbles: true,
            cancelable: true,
            composed: true,
            ...modifiers,
          }),
        );
      const goesOn = send("keydown", target);
      if (goesOn && key === "Enter") enter(target, modifiers);
      // The key can have closed the panel or moved the focus.
      const now = target.isConnected ? target : (focused() ?? document.body);
      if (
        send("keyup", now) &&
        goesOn &&
        key === " " &&
        now === target &&
        (target.matches("button,summary") ||
          isButton(target) ||
          isCheckable(target))
      ) {
        target.click();
      }
    },
    /** Wait for what the host shows, for example `() => ui.panels()[0]`. */
    async waitFor(check, { timeout = 2000 } = {}) {
      const end = Date.now() + timeout;
      for (;;) {
        const value = check();
        if (value && (!Array.isArray(value) || value.length)) return value;
        if (Date.now() >= end) {
          const shown = panels()
            .map((item) => item.title)
            .concat(notices().map((item) => item.text));
          throw new Error(
            `Timed out. Shown now: ${shown.join(" | ") || "nothing"}`,
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    },
  };
}
