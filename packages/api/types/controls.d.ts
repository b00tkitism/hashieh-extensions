import type { Disposable } from "./common.js";

export interface ControlAction {
  label: string;
  detail?: string;
  disabled?: boolean;
  /** The `d` of an SVG path of 24 by 24, drawn with strokes before the label. */
  icon?: string;
  /**
   * Make the item a toggle: `aria-pressed` in a toolbar, a checked item in a
   * menu or list. The host does not flip it: change your data and call
   * `update` on the control.
   */
  checked?: boolean;
  /** With `checked`: one choice of several, as in a radio group. */
  radio?: boolean;
  kind?: "default" | "danger";
  /**
   * Shown beside the label, in the syntax of manifest keybindings, such as
   * "$mod+Shift+KeyK". It binds no key; register a command for that.
   */
  shortcut?: string;
  /** Draw a line before this item. */
  separatorBefore?: boolean;
  /**
   * Items of a submenu. In a toolbar the item opens them as a menu, and a
   * searchable list shows them under the label of this one. Menus have up to
   * four levels.
   */
  children?: ControlAction[];
  /** Required without `children`. */
  onClick?(): unknown;
}
export interface ControlList {
  /**
   * Replace the actions, and the label if one is given. Open menus and the
   * focus stay: items are known by their label. Does nothing after the plugin
   * has stopped.
   */
  update(actions: ControlAction[], label?: string): void;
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
  menu(
    label: string,
    actions: ControlAction[],
    options?: { icon?: string; iconOnly?: boolean },
  ): HTMLButtonElement & ControlList;
  /**
   * A row of buttons that the arrow keys walk through. With `iconOnly`, items
   * with an icon show their label as a tooltip.
   */
  toolbar(
    label: string,
    actions: ControlAction[],
    options?: { iconOnly?: boolean },
  ): HTMLDivElement & ControlList;
  searchableList(
    label: string,
    actions: ControlAction[],
    empty: string,
  ): HTMLDivElement & ControlList;
  /**
   * The buttons at the end of a form or panel, aligned as the app aligns them.
   * Put the main action last.
   */
  footer(children: HTMLElement[]): HTMLDivElement;
  /** Auto-fit columns collapse to the width of the containing pane. */
  layout(
    children: HTMLElement[],
    options?: { minColumnWidth?: number },
  ): HTMLDivElement;
  field(
    label: string,
    options?: {
      value?: string;
      type?: "text" | "search" | "number" | "url" | "password" | "date";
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
  /**
   * A visible label, a description and an error around a control. The label
   * names the control, whose aria-label it replaces. Give any element: a field,
   * a list, or a widget of your own, which becomes a named group.
   */
  formField(
    label: string,
    control: HTMLElement,
    options?: FormFieldOptions,
  ): FormField;
  /** The browser's own list, with the picker of the phone. */
  select(
    label: string,
    choices: readonly (string | SelectChoice)[],
    options?: { value?: string; onChange?: (value: string) => unknown },
  ): HTMLSelectElement & {
    /** Replace the choices. The chosen value stays if it is still there. */
    update(choices: readonly (string | SelectChoice)[], value?: string): void;
  };
  /** A box with its label beside it. Read and set `input.checked`. */
  checkbox(
    label: string,
    options?: {
      checked?: boolean;
      disabled?: boolean;
      /** Draw and announce it as a switch. */
      switch?: boolean;
      onChange?: (checked: boolean) => unknown;
    },
  ): HTMLLabelElement & { input: HTMLInputElement };
  /** `value`, `min` and `max` are written as in HTML: "2026-03-04". */
  date(
    label: string,
    options?: {
      value?: string;
      type?: "date" | "datetime-local" | "time" | "month";
      min?: string;
      max?: string;
      onChange?: (value: string) => unknown;
    },
  ): HTMLInputElement;
  /**
   * Tabs with their panels, chosen by click or arrow keys. A content function
   * runs when its tab is first shown. `onChange` hears the user's choices, not
   * `select`.
   */
  tabs(
    label: string,
    tabs: TabItem[],
    options?: { selected?: string; onChange?: (id: string) => unknown },
  ): HTMLDivElement & {
    readonly selected: string;
    select(id: string): void;
    /** A tab that stays, by ID, keeps what its function has built. */
    update(tabs: TabItem[]): void;
  };
  /** Without a value it shows that something goes on. `max` is 1 by default. */
  progress(
    label: string,
    options?: { value?: number; max?: number },
  ): HTMLProgressElement & { set(value?: number, max?: number): void };
}
export interface SelectChoice {
  value: string;
  /** By default the value. */
  label?: string;
  disabled?: boolean;
  /** Choices with the same group are shown under its name. */
  group?: string;
}
export interface TabItem {
  id: string;
  label: string;
  icon?: string;
  disabled?: boolean;
  content: HTMLElement | (() => HTMLElement);
}
export interface FormFieldOptions {
  description?: string;
  /** Shown from the start, as after FormField.setError. */
  error?: string;
  /** Marks the label and the control. Checking the value stays yours. */
  required?: boolean;
}
export type FormField = HTMLDivElement & {
  /** Show an error and announce it, or take it away without an argument. */
  setError(message?: string): void;
};
/**
 * The theme variables that are defined on the page, for the styles of plugins.
 * They follow the theme of the app. The README says what each one is for.
 */
export type ThemeToken =
  | "--affine-ext-surface"
  | "--affine-ext-subtle"
  | "--affine-ext-text"
  | "--affine-ext-muted"
  | "--affine-ext-line"
  | "--affine-ext-hover"
  | "--affine-ext-accent"
  | "--affine-ext-on-accent"
  | "--affine-ext-danger"
  | "--affine-ext-radius"
  | "--affine-ext-font";
export interface AppearanceUI {
  appearance(): Appearance;
  onAppearanceChange(callback: (appearance: Appearance) => void): Disposable;
  injectStyle(css: string): Disposable;
}
