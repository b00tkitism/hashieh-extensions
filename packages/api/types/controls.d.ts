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
  /**
   * A list of any length that only has elements for the rows near what shows,
   * so 10,000 rows cost about as much as 30. The host draws the rows; `render`
   * returns the content of one. `supports("virtual-list")`.
   *
   * It scrolls by itself and is at most 60% of the window high until your style
   * sheet says otherwise. A row that has focus keeps its element while the
   * user scrolls away. Screen readers hear each row's number and the count.
   */
  virtualList(options: VirtualListOptions): VirtualList;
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

export interface VirtualListOptions {
  /** Names the list for screen readers. */
  label?: string;
  count: number;
  /**
   * The height of a row in pixels before it has been drawn. The host measures
   * each drawn row, so rows may differ and change in height.
   */
  estimateSize: number | ((index: number) => number);
  /**
   * What tells an item from all others, such as its id: with it, the row that
   * the user is busy in follows its item. Give one as soon as items can be
   * added, removed or sorted anywhere but at the end. Without it, an item is
   * its index, and what is typed goes to the item that has the index now.
   */
  key?(index: number): string | number;
  /**
   * The content of one row. Called again after the row left and came back.
   *
   * A row can outlive changes of your data, and its index with a `key`. So let
   * its listeners look the item up by its id when they run, and do not keep the
   * index or an object that you replace.
   */
  render(index: number): HTMLElement;
  /**
   * Change a drawn row to show its item as it is now. With it, `update()` calls
   * this for the rows whose item is still at its index, and for the one with
   * the focus, in place of drawing them anew. Use it where something in a row
   * must change while the user types in it, such as a total or an error. Do not
   * write to a field whose text is already right: that can move the caret.
   */
  refresh?(element: HTMLElement, index: number): void;
  /** A drawn row left the list. Release what `render` took for it. */
  release?(element: HTMLElement, index: number): void;
}
export type VirtualList = HTMLDivElement & {
  /**
   * Draw the rows again from your data, which may have another length.
   *
   * A row that the user is busy in is not replaced: one with the focus in a
   * field, in editable text or on an open picker, or that is being pressed,
   * until the `click`. It keeps its element, so the caret, undo and an input
   * method go on, moves with its item (see `key`), and is drawn anew once the
   * user is done. To change it before that, give `refresh`.
   *
   * So a field stays until the focus leaves it, also when `render` would no
   * longer draw it. To close it from its `keydown` listener, as on Enter or
   * Escape, first give the focus to its row:
   *
   * ```ts
   * field.closest<HTMLElement>("[role=listitem]")?.focus();
   * list.update();
   * ```
   *
   * A button, a link or a box that has the focus is replaced at once, and the
   * focus goes to the one with the same `id` or `name`, or else the one at the
   * same place if the row has the same kinds of controls. Give a `name` to a
   * control that can move or whose neighbours can come and go. Where the
   * control or the item is gone, the row at that place has the focus, and no
   * key acts on another control.
   *
   * Called from the `click` of a button or a link, or from the `change` of a
   * checkbox or radio button, the rows are drawn before this returns, so you can
   * focus a field that the press has opened. That is not always so elsewhere.
   * Called while the focus moves, as from the `change` or `blur` listener of a
   * field, they are drawn once it has arrived. The pressed row is drawn after
   * the press when called from its `pointerdown`, `pointerup` or `keyup`, or
   * from the `click` or `input` of a checkbox, a radio button or their label. A
   * call without `count` keeps the count.
   */
  update(count?: number): void;
  /** Bring a row to the top. */
  scrollToIndex(index: number): void;
  /**
   * Release the rows. The host also does this when the plugin stops; call it
   * when you make a new list each time a panel opens.
   */
  dispose(): void;
};

/** `ctx.ui.sortable(container, options)` */
export interface SortableOptions {
  /**
   * A selector for the items inside the container, such as `"li"`. Each item
   * needs a `data-sort-id` or `id` that stays with it.
   */
  items: string;
  /** Names this list in `onMove`. Default: the container's `data-sort-id` or
   * `id`. Required with `group`. */
  id?: string;
  /** Your lists with the same group exchange items, such as the columns of a
   * board. Give each container an `aria-label`: it is read out. */
  group?: string;
  /**
   * A selector, inside an item, for the part that drags it. Without it the
   * whole item does: a finger then has to rest on it first, so that it can
   * still scroll the list. Buttons, fields and links in an item keep their
   * presses, as does anything with `data-no-drag`.
   */
  handle?: string;
  /** Items are in a column, the default, or in a row. */
  orientation?: "vertical" | "horizontal";
  /** What screen readers call an item. Default: its `aria-label` or text. */
  label?(item: HTMLElement): string;
  /**
   * The user moved item `id` into the list `container`, before the item
   * `before`, or to the end without it. Change your data and draw it: the host
   * has moved nothing. The item may be gone or elsewhere by now, so look both
   * up by ID. Keep the containers themselves and draw inside them.
   */
  onMove(id: string, to: { container: string; before?: string }): unknown;
}
