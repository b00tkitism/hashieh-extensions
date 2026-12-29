import type { Disposable } from "./common.js";

/** One-use, short-lived return point for the current page. No content is read. */
export interface FocusBookmark extends Disposable {
  /** Returns false if focus moved elsewhere or the control can no longer receive it. */
  restore(): boolean;
}

export interface KeyboardGroupOptions {
  /** Horizontal by default. Left and right follow the writing direction. */
  orientation?: "horizontal" | "vertical";
  /** Wrap at either end by default. */
  wrap?: boolean;
}

export interface KeyboardGroup extends Disposable {
  readonly element: HTMLDivElement;
  /** Recheck after layout changes. Native disabled and hidden changes are observed. */
  refresh(): void;
}

/** Feature accessibility. The controls follow the current host and page. */
export interface AccessibilityUI {
  /** Speak a short, attributed plain-text message. Dispose to cancel it. */
  announce(message: string, priority?: "polite" | "assertive"): Disposable;
  rememberFocus(): FocusBookmark;
  /** A named toolbar for one to 100 detached buttons. Arrows, Home and End
   * move the single tab stop. Enter and Space keep normal button behavior. */
  keyboardGroup(
    label: string,
    buttons: readonly HTMLButtonElement[],
    options?: KeyboardGroupOptions,
  ): KeyboardGroup;
}
