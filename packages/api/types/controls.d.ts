import type { Disposable } from "./common.js";

export interface ControlAction {
  label: string;
  detail?: string;
  disabled?: boolean;
  onClick(): unknown;
}
export interface Appearance {
  theme: "light" | "dark";
  locale: string;
  direction: "rtl" | "ltr";
  reducedMotion: boolean;
  coarsePointer: boolean;
}
export interface Controls {
  /** Keyboard-enabled menu trigger. The host manages focus and dismissal. */
  menu(label: string, actions: ControlAction[]): HTMLButtonElement;
  toolbar(label: string, actions: ControlAction[]): HTMLDivElement;
  searchableList(
    label: string,
    actions: ControlAction[],
    empty: string,
  ): HTMLDivElement;
  /** Auto-fit columns collapse to the width of the containing pane. */
  layout(
    children: HTMLElement[],
    options?: { minColumnWidth?: number },
  ): HTMLDivElement;
  field(
    label: string,
    options?: {
      value?: string;
      type?: "text" | "search" | "number" | "url";
    },
  ): HTMLInputElement;
  textarea(label: string, value?: string): HTMLTextAreaElement;
  button(
    label: string,
    options?: {
      kind?: "default" | "primary" | "danger";
      submit?: boolean;
      onClick?: () => unknown;
    },
  ): HTMLButtonElement;
}
export interface AppearanceUI {
  appearance(): Appearance;
  onAppearanceChange(callback: (appearance: Appearance) => void): Disposable;
  injectStyle(css: string): Disposable;
}
