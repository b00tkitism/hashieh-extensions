// The mouse and the keyboard of a person. Each step of a press happens as in a
// browser: only to what is there then, and only if no handler prevents it.
import { deepActive, disabled, isFocusable, submits } from "./dom.mjs";
import { inside, look, outward, topModal } from "./page.mjs";

const buttons = ["submit", "button", "reset", "image"];
export const isButton = ({ tagName, type }) =>
  tagName === "BUTTON" || (tagName === "INPUT" && buttons.includes(type));
export const isCheckable = ({ tagName, type }) =>
  tagName === "INPUT" && (type === "checkbox" || type === "radio");

const isControl = (element) => element.matches("button,input,select,textarea");

// Those that keep Enter from submitting a form without a button, if there are
// several.
const typed = new Set(
  "text search tel url email password date month week time datetime-local number".split(
    " ",
  ),
);

export function createHands(window, body) {
  const { document } = window;
  const canUse = (element) =>
    look(window).canReach(element, body) && !disabled(element);
  /** What has the focus takes keys also where no pointer gets to it. */
  const takesKeys = (element) =>
    look(window).isShown(element) && !disabled(element);

  const event = (type, init) =>
    new window[type.startsWith("mouse") ? "MouseEvent" : "PointerEvent"](type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      ...(!type.startsWith("mouse") && {
        pointerType: "mouse",
        isPrimary: true,
      }),
      ...init,
    });

  // React and Lit draw what a press or a key changed before the next step of it.
  function drawn() {
    globalThis.__AFFINE_EXT__?.modules["react-dom"].flushSync();
    // Those whose own `scheduleUpdate` waits draw when they want to.
    const later = new Set();
    // One update can ask for another, but not without end.
    for (let round = 0; round < 9; round++) {
      const waiting = [...inside(document)].filter(
        (each) => each.isUpdatePending && !later.has(each),
      );
      if (!waiting.length) return;
      for (const element of waiting) {
        later.add(element);
        element.performUpdate = function () {
          later.delete(element);
          delete element.performUpdate;
          return element.performUpdate();
        };
        try {
          element.scheduleUpdate();
        } catch (error) {
          // Nobody handles it in a browser either.
          Promise.reject(error);
        }
        delete element.performUpdate;
      }
    }
  }
  /** An event that a person causes. */
  function dispatch(target, event) {
    const goesOn = target.dispatchEvent(event);
    drawn();
    return goesOn;
  }

  let last;
  /** Move the mouse there from where it was. */
  function hover(target) {
    const from = last?.isConnected ? last : null;
    if (from === target) return;
    last = target;
    const left = from ? outward(from) : [];
    const entered = outward(target);
    const gone = left.filter((each) => !entered.includes(each));
    const come = entered.filter((each) => !left.includes(each)).reverse();
    const only = { bubbles: false, cancelable: false, composed: false };
    for (const kind of ["pointer", "mouse"]) {
      const tell = (name, elements, init) => {
        for (const each of elements) dispatch(each, event(kind + name, init));
      };
      if (from) tell("out", [from], { relatedTarget: target });
      tell("leave", gone, { ...only, relatedTarget: target });
      tell("over", [target], { relatedTarget: from });
      tell("enter", come, { ...only, relatedTarget: from });
    }
    for (const type of ["pointermove", "mousemove"]) {
      dispatch(target, event(type));
    }
  }

  /** Press the mouse on it, and let go. */
  function press(control) {
    hover(look(window).middleOf(control));
    const target = look(window).middleOf(control);
    const path = outward(target);
    // What a handler took away gets no more events, but what it was in does.
    const left = (element) =>
      element.isConnected
        ? element
        : (path.find((each) => each.isConnected) ?? body);
    const send = (to, type, init) => dispatch(left(to), event(type, init));
    // A disabled control gets none of `mousedown`, `mouseup` and `click`.
    const isOff = (element) =>
      outward(element).some((each) => isControl(each) && disabled(each));

    const hasMouse = send(target, "pointerdown", { buttons: 1 });
    if (
      hasMouse &&
      (isOff(target) || send(target, "mousedown", { buttons: 1, detail: 1 }))
    ) {
      focusFrom(target);
    }
    // A browser looks again for what is under the pointer when it goes up.
    const end = path.find(look(window).isShown) ?? body;
    send(end, "pointerup");
    if (hasMouse && !isOff(left(end))) send(end, "mouseup", { detail: 1 });
    if (target.isConnected && !isOff(end)) {
      // `end` is what both ends of the press are in.
      const goesOn = send(end, "click", { detail: 1 });
      // happy-dom submits a form only for a click on the button itself.
      const isInside = path.indexOf(end) < path.indexOf(control);
      if (goesOn && isInside && control.tagName === "BUTTON") {
        const { form, type, isConnected } = control;
        if (type === "submit" && isConnected) form?.requestSubmit(control);
        if (type === "reset") form?.reset();
        drawn();
      }
    }
    const active = deepActive(document);
    if (active && (disabled(active) || !look(window).isShown(active))) {
      leave(active);
    }
  }

  /** Take the focus, as a browser does from what is disabled or hidden. */
  function leave(element) {
    Object.defineProperty(element, "disabled", {
      configurable: true,
      value: false,
    });
    element.blur();
    delete element.disabled;
    drawn();
  }

  /** A press gives the focus to the nearest that can have it, or takes it. */
  function focusFrom(element) {
    const next = outward(element).find(
      (each) => isFocusable(each) && look(window).isShown(each),
    );
    if (next && next === deepActive(document)) return;
    if (!next) {
      deepActive(document)?.blur();
      drawn();
      return;
    }
    // A `blur` handler can take away what would get the focus.
    let isLost = false;
    const check = () => {
      drawn();
      isLost ||= !isFocusable(next) || !look(window).isShown(next);
    };
    const { dispatchEvent } = next;
    next.dispatchEvent = (event) => {
      check();
      return isLost || dispatchEvent.call(next, event);
    };
    next.focus();
    check();
    if (isLost) leave(next);
    next.dispatchEvent = dispatchEvent;
  }

  /** What Enter does if no handler prevents it. */
  function enter(element, { ctrlKey, altKey, metaKey }) {
    if (element.matches("a[href]")) return element.click();
    if (ctrlKey || altKey || metaKey) return undefined;
    if (element.matches("summary") || isButton(element)) return element.click();
    if (element.tagName !== "INPUT" || !element.form) return undefined;
    const fields = [...element.form.elements];
    const button = fields.find(submits);
    // A disabled one keeps the form from being sent, and `click` does nothing.
    if (button) return disabled(button) ? undefined : button.click();
    if (fields.filter(({ type }) => typed.has(type)).length > 1)
      return undefined;
    return element.form.requestSubmit();
  }

  /** The key of a keyboard that gives this one, but for signs. */
  const codeOf = (key) => {
    if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
    if (/^\d$/.test(key)) return `Digit${key}`;
    if (key === " ") return "Space";
    if (/^(Alt|Control|Meta|Shift)$/.test(key)) return `${key}Left`;
    return key.length > 1 ? key : "";
  };
  /** Press a key on it and let go. */
  function type(target, key, modifiers) {
    const hadFocus = target === deepActive(document);
    // Each event goes to what has the focus by then.
    const now = () =>
      target.isConnected && (!hadFocus || target === deepActive(document))
        ? target
        : (deepActive(document) ?? document.body);
    const send = (type, to = now()) =>
      dispatch(
        to,
        new window.KeyboardEvent(type, {
          key,
          code: codeOf(key),
          bubbles: true,
          cancelable: true,
          composed: true,
          ...modifiers,
        }),
      );
    const goesOn = send("keydown");
    if (goesOn && (key === "Enter" || key.length === 1)) {
      const at = now();
      if (send("keypress", at) && key === "Enter" && takesKeys(at)) {
        enter(at, modifiers);
      }
    }
    if (goesOn && key === "Escape") {
      const modal = topModal(window, body);
      const init = { cancelable: true };
      if (modal?.dispatchEvent(new window.Event("cancel", init))) modal.close();
    }
    const lets = send("keyup") && goesOn && key === " " && now() === target;
    if (
      lets &&
      (target.matches("summary,[type=file]") ||
        isButton(target) ||
        isCheckable(target)) &&
      takesKeys(target)
    ) {
      target.click();
    }
    drawn();
  }

  return { canUse, dispatch, press, type };
}
