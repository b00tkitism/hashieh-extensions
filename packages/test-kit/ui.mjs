// What one editor shows with `dom: true`: the host's own panels, dialogs,
// menus and notices, which a test reads and answers as a person would.
import { deepActive, disabled, openOf } from "./dom.mjs";
import { inside, look, outward, roleOf } from "./page.mjs";
import { createHands, isButton, isCheckable } from "./press.mjs";

const pressed = new Set(
  "button checkbox combobox link menuitem menuitemcheckbox menuitemradio option radio switch tab treeitem".split(
    " ",
  ),
);
const isField = (element) =>
  element.matches(
    "input:not([type=hidden]),textarea,select,[contenteditable]:not([contenteditable=false])",
  ) && !isButton(element);
const isPressable = (element) =>
  isButton(element) ||
  isCheckable(element) ||
  (pressed.has(roleOf(element)) &&
    element.tagName !== "OPTION" &&
    !isField(element));

/** Choose an option by its value or its text. Undefined if it is chosen. */
function optionOf(select, name, value) {
  const options = [...select.options];
  const says = (each) => each.textContent.replace(/\s+/g, " ").trim();
  const option =
    options.find((each) => each.value === value) ??
    options.find((each) => says(each) === value);
  if (!option) {
    throw new Error(
      `"${name}" has no "${value}". There is: ${options.map(says).join(", ") || "nothing"}`,
    );
  }
  if (option.disabled || option.closest("optgroup[disabled]")) {
    throw new Error(`"${value}" of "${name}" is disabled`);
  }
  const before = options.filter((each) => each.selected);
  return before.length === 1 && before[0] === option ? undefined : option;
}

// Of these, a browser takes any text and cuts it at `maxlength`.
const freeText = /^(email|password|search|tel|text|textarea|url)$/;

export function createUI(window, body) {
  const { canUse, dispatch, press, type } = createHands(window, body);

  /** A control by its name, and what is pressed for it. */
  function find(within, fits, name) {
    const page = look(window);
    const all = [...inside(within)]
      .filter(fits)
      .map((element) => ({ element, own: page.nameOf(element) }));
    // Where a name has spaces depends on how it is drawn.
    const plain = (value) => value.replace(/\s+/g, "");
    let matches = all.filter(({ own }) => plain(own) === plain(name));
    if (!matches.length) {
      const wanted = plain(name).toLowerCase();
      matches = all.filter(({ own }) =>
        plain(own).toLowerCase().includes(wanted),
      );
    }
    if (!matches.length) {
      const names = all.map(({ own }) => own).filter(Boolean);
      throw new Error(
        `No "${name}" here. There is: ${names.join(", ") || "nothing"}`,
      );
    }
    for (const { element, own } of matches) {
      // One that is drawn by its label is pressed there.
      const byLabel = isCheckable(element) || element.type === "file";
      const labels = byLabel ? page.labelsOf(element) : [];
      const place = [element, ...labels].find((each) =>
        page.canReach(each, body),
      );
      if (!place) continue;
      if (disabled(element) || element.getAttribute("aria-disabled") === "true")
        throw new Error(`"${own}" is disabled`);
      return { element, own, place };
    }
    const { element, own } = matches[0];
    throw new Error(
      page.isShown(element)
        ? `"${own}" cannot be pressed: it is inert, behind a dialog or without pointer events`
        : `"${own}" is not shown`,
    );
  }

  const click = (within, name) => press(find(within, isPressable, name).place);

  function answer(input, files) {
    const chosen = [files].flat();
    if (chosen.length > 1 && !input.multiple && !input.webkitdirectory) {
      throw new Error("The chooser takes one file. It is not `multiple`");
    }
    openOf(window).choosers.delete(input);
    const tell = (name, init) =>
      dispatch(input, new window.Event(name, { bubbles: true, ...init }));
    if (!chosen.length) {
      tell("cancel");
      return;
    }
    const list = new window.FileList();
    list.push(...chosen);
    input.files = list;
    tell("input", { composed: true });
    tell("change");
  }

  /** As a person: press the field, then type over what is in it. */
  function fill(within, name, value) {
    const { element, own, place } = find(within, isField, name);
    const { tagName } = element;
    if (isCheckable(element)) {
      if (element.checked === !!value) return;
      if (element.type === "radio" && !value) {
        throw new Error(`Choose another option instead of clearing "${own}"`);
      }
      press(place);
      return;
    }
    const isFile = element.type === "file";
    const files = [value].flat();
    if (isFile !== files.every((each) => each instanceof File)) {
      throw new Error(
        isFile ? `"${own}" takes files` : `"${own}" takes no files`,
      );
    }
    if (element.readOnly) throw new Error(`"${own}" is read-only`);
    const data = String(value);
    const option = tagName === "SELECT" && optionOf(element, own, data);
    if (option === undefined) return;
    press(place);
    if (isFile) {
      if (!openOf(window).choosers.has(element)) {
        throw new Error(`"${own}" opened no chooser when it was pressed`);
      }
      answer(element, files);
      return;
    }
    if (!canUse(element) || element.readOnly) {
      throw new Error(`"${own}" could not be used after it was pressed`);
    }
    if (!outward(deepActive(window.document)).includes(element)) {
      throw new Error(`"${own}" did not get the focus when it was pressed`);
    }
    const tell = (Type, type, init) =>
      dispatch(
        element,
        new window[Type](type, { bubbles: true, composed: true, ...init }),
      );
    if (option) {
      element.selectedIndex = [...element.options].indexOf(option);
      tell("Event", "input");
      tell("Event", "change", { composed: false });
      return;
    }
    const init = { data, inputType: "insertText" };
    if (!tell("InputEvent", "beforeinput", { ...init, cancelable: true })) {
      return;
    }
    if (tagName === "INPUT" || tagName === "TEXTAREA") {
      const isFree = freeText.test(element.type);
      const { maxLength } = element;
      const { prototype } =
        window[
          tagName === "INPUT" ? "HTMLInputElement" : "HTMLTextAreaElement"
        ];
      const { set } = Object.getOwnPropertyDescriptor(prototype, "value");
      const before = element.value;
      // Not `element.value = …`: React puts a setter of its own on the element,
      // and takes what goes through it for no change by the user.
      set.call(
        element,
        isFree && maxLength >= 0 ? data.slice(0, maxLength) : data,
      );
      if (!isFree && element.value !== data) {
        set.call(element, before);
        throw new Error(`"${own}" does not take "${data}"`);
      }
    } else {
      element.textContent = data;
    }
    tell("InputEvent", "input", init);
    if ("value" in element) tell("Event", "change", { composed: false });
  }

  const textOf = (element) => look(window).textOf(element);
  const panel = (element) => ({
    element,
    title: element.getAttribute("aria-label") ?? "",
    get text() {
      return textOf(element.querySelector(".ext-content") ?? element);
    },
    get open() {
      return element.isConnected && element.hasAttribute("open");
    },
    click: (name) => click(element, name),
    fill: (name, value) => fill(element, name, value),
    close() {
      const button = element.querySelector(".ext-close");
      if (canUse(button)) press(button);
      else if (this.open) throw new Error(`"${this.title}" is behind a dialog`);
    },
  });

  const panels = () =>
    [...body.querySelectorAll("dialog")]
      .filter((dialog) => dialog.hasAttribute("open"))
      .map(panel);
  const top = () => {
    const found = panels().at(-1);
    if (!found) {
      throw new Error("Nothing here has the focus, and no dialog is open");
    }
    return found;
  };
  const notices = () =>
    [...body.querySelectorAll(".ext-toast")].map((element) => ({
      element,
      text: textOf(element.querySelector(".ext-toast-text") ?? element),
      click: (name) => click(element, name),
    }));

  return {
    /** The element that the editor's panels and notices are in. */
    body,
    /** Open panels and dialogs, the newest last. */
    panels,
    notices,
    /**
     * Answer the file chooser that `ctx.files.pick`, `pickDirectory` or a file
     * field opened, as the user does. No files stands for Cancel.
     */
    async chooseFiles(files = []) {
      const { choosers } = openOf(window);
      const input = await this.waitFor(() =>
        [...choosers].findLast(([each, onPage]) =>
          // One that never was on the page belongs to no editor.
          onPage ? outward(each).includes(body) : !each.isConnected,
        ),
      );
      answer(input[0], files);
    },
    /** Press a button, option or checkbox of the newest dialog, else anywhere. */
    click(name) {
      click(panels().at(-1)?.element ?? body, name);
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
      const active = deepActive(document);
      const isFree = !active || active === document.body;
      if (!isFree && !outward(active).includes(body)) {
        const name = look(window).nameOf(active) || active.localName;
        throw new Error(
          `"${name}" has the focus, which is not in this editor. Press or fill something here first`,
        );
      }
      type(isFree ? top().element : active, key, modifiers);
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
