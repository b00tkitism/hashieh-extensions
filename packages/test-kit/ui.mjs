// What one editor shows with `dom: true`: the host's own panels, dialogs,
// menus and notices, which a test reads and answers as a person would.

const text = (element) => element.textContent.replace(/\s+/g, " ").trim();

/** How a screen reader would name a control. */
function nameOf(element) {
  const label = element.getAttribute("aria-label");
  if (label) return label.trim();
  const labelled = element.getAttribute("aria-labelledby");
  if (labelled) {
    const names = labelled
      .split(" ")
      .map((id) => element.ownerDocument.getElementById(id));
    return names.filter(Boolean).map(text).join(" ");
  }
  if (element.id) {
    const found = element.ownerDocument.querySelector(
      `label[for="${element.id}"]`,
    );
    if (found) return text(found);
  }
  const wrapping = element.closest("label");
  if (wrapping) return text(wrapping);
  return (
    text(element) ||
    element.getAttribute("title") ||
    element.getAttribute("placeholder") ||
    element.getAttribute("name") ||
    ""
  );
}

const pressable =
  "button,[role=button],[role=menuitem],[role=option],[role=tab],a[href],input[type=checkbox],input[type=radio],summary";
const field = "input,textarea,select,[contenteditable=true]";

function find(within, selector, name) {
  const all = [...within.querySelectorAll(selector)];
  const matches = (test) => all.filter((element) => test(nameOf(element)));
  let found = matches((own) => own === name);
  if (!found.length)
    found = matches((own) => own.toLowerCase().includes(name.toLowerCase()));
  if (!found.length) {
    const names = all.map(nameOf).filter(Boolean);
    throw new Error(
      `No "${name}" here. There is: ${names.join(", ") || "nothing"}`,
    );
  }
  return found[0];
}

export function createUI(window, body) {
  const press = (within, name) => {
    const target = find(within, pressable, name);
    if (target.disabled || target.getAttribute("aria-disabled") === "true") {
      throw new Error(`"${name}" is disabled`);
    }
    target.click();
  };
  const fill = (within, name, value) => {
    const target = find(within, field, name);
    if (target.type === "checkbox") target.checked = !!value;
    else if ("value" in target) target.value = String(value);
    else target.textContent = String(value);
    for (const type of ["input", "change"]) {
      target.dispatchEvent(new window.Event(type, { bubbles: true }));
    }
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
      press(element, text(element.querySelector(".ext-close")));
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
    /** Type into a field of the newest dialog, by its label. */
    fill(name, value) {
      fill(top().element, name, value);
    },
    /** Press a key where the focus is, or in the newest dialog. */
    press(key, modifiers = {}) {
      const active = window.document.activeElement;
      const target = active && body.contains(active) ? active : top().element;
      for (const type of ["keydown", "keyup"]) {
        target.dispatchEvent(
          new window.KeyboardEvent(type, {
            key,
            bubbles: true,
            cancelable: true,
            ...modifiers,
          }),
        );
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
