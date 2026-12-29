import type { Disposable } from "./common.js";
import type { SharedControls } from "./shared-controls.js";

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
  /** Additional display preferences with env.supports("accessibility"). */
  contrast: "default" | "more" | "less" | "custom";
  forcedColors: boolean;
  reducedTransparency: boolean;
}
export interface Controls extends SharedControls {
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
   * sheet says otherwise. Screen readers hear each row's number and the count.
   *
   * A row that the user is in is never replaced: one that has the focus, or
   * that is pressed, until `click`, `dblclick`, `submit` and `change` have
   * come. So typing, undo and forms work as in a plain page. Give `refresh` to
   * change such a row, and `key` if items can move.
   *
   * ```ts
   * const list = ctx.ui.controls.virtualList({
   *   count: tasks.length,
   *   estimateSize: 44,
   *   key: (index) => tasks[index].id,
   *   render(index) {
   *     const { id } = tasks[index];
   *     const box = document.createElement("input");
   *     box.type = "checkbox";
   *     box.addEventListener("change", () => {
   *       // Its index can be another one by now.
   *       const task = tasks.find((other) => other.id === id);
   *       if (task) task.done = box.checked;
   *       list.update();
   *     });
   *     const row = document.createElement("label");
   *     row.append(box, document.createElement("span"));
   *     show(row, index);
   *     return row;
   *   },
   *   refresh: show,
   * });
   * function show(row: HTMLElement, index: number) {
   *   const { title, done } = tasks[index];
   *   row.querySelector("input")!.checked = done;
   *   const name = row.querySelector("span")!;
   *   const text = done ? `${title} (done)` : title;
   *   if (name.textContent !== text) name.textContent = text;
   * }
   * ```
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
  | "--hashieh-ext-surface"
  | "--hashieh-ext-subtle"
  | "--hashieh-ext-text"
  | "--hashieh-ext-muted"
  | "--hashieh-ext-line"
  | "--hashieh-ext-hover"
  | "--hashieh-ext-accent"
  | "--hashieh-ext-on-accent"
  | "--hashieh-ext-danger"
  | "--hashieh-ext-radius"
  | "--hashieh-ext-font";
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
   * What tells an item from all others, such as its id. With it, a drawn row
   * and the focus go where their item goes. Give one as soon as items can be
   * added, removed or sorted anywhere but at the end. Without it, an item is
   * its index.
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
   * Change a drawn row in place, so that it shows its item as it is now.
   * `element` is what `render` returned. **Give it whenever rows have controls**
   * such as a checkbox, a field, or a button that opens a field.
   *
   * With it, `update()` calls this for every drawn row whose item is still
   * there, before it returns, and also for the row that the user is in. So the
   * row can open a field on a click and give it the focus, or close it on Enter
   * or Escape. If the control with the focus goes away, the row has the focus,
   * also when Lit or React removes it a moment later (within half a second).
   *
   * Write only what differs: writing to a field moves its caret, and a button
   * whose content is replaced while it is pressed may get no `click`. Save what
   * the user did before you call `update()`, as this writes what you have
   * stored. For a checkbox or a radio button that is from `change`: its `click`
   * comes before, and a refresh in between takes the choice back.
   */
  refresh?(element: HTMLElement, index: number): void;
  /** A drawn row left the list. Release what `render` took for it. */
  release?(element: HTMLElement, index: number): void;
}
export type VirtualList = HTMLDivElement & {
  /**
   * Show your data as it is now. It may have another length; without `count`
   * the list keeps the one it has.
   *
   * With `refresh`, the drawn rows have changed when this returns. Without it,
   * they are drawn anew through `render` some time later, and never while this
   * runs. A row that the user is in, with the focus or a press, is only drawn
   * anew after the user has left it.
   *
   * So without `refresh`, a field in a row does not open or close by this while
   * the user is in the row. In developer mode the console says so once.
   *
   * New rows are drawn soon after this returns, and rows whose item is gone are
   * removed then. If the user was in one, the row at its place has the focus.
   */
  update(count?: number): void;
  /** Bring a row to the top. It is drawn soon after this returns. */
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
   * needs a `data-sort-id` or `id` that stays with it: with another ID it is
   * another item, and the focus leaves it, also while the user types in it. If
   * a server gives a new item its ID later, keep the temporary ID in
   * `data-sort-id` and store the server's ID separately.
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
   *
   * The focus belongs to an item, not to its element. When you draw the item in
   * a new element, that gets the focus. When its element shows another item, the
   * focus goes to the right one, or away if there is none: no key may delete an
   * item that the user did not choose. So draw with keys, such as `key={id}` in
   * React or `repeat` in Lit. Without them, a field or button in an item loses
   * the focus whenever the items around it change, and after a deletion nothing
   * has the focus.
   *
   * A moved item may be drawn later. If you save or ask first, return a promise
   * that settles when you have drawn: the focus waits for the item until two
   * seconds after that, and for a minute at most. It stops waiting when the user
   * goes on with something else. Ask with `ctx.ui.confirm` or in another dialog
   * that you open, and close that before the promise settles.
   *
   * To put the focus somewhere yourself, draw first, then call `focus()`. The
   * item needs its own `tabindex="0"` for that, as the host adds one only a
   * moment after you have drawn. Do this also after Undo or a shortcut of yours
   * that moves an item to another list: the host follows an item to another list
   * only after `onMove`. The host does not follow items in a closed
   * shadow root while they wait to be drawn.
   */
  onMove(id: string, to: { container: string; before?: string }): unknown;
}
