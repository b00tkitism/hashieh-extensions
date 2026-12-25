import type { Disposable } from "./common.js";

/** Where a link in Markdown leads: to an address or a note in this workspace. */
export type MarkdownLink =
  | { url: string; doc?: undefined; block?: undefined }
  | { url?: undefined; doc: string; block?: string };
export interface MarkdownView extends Disposable {
  /** Show this whole text instead. Call it as often as the text grows. */
  update(markdown: string): void;
}

/** How the user tried to close a panel. "backdrop" is a press outside it,
 * "back" is Android Back. */
export type PanelCloseReason = "escape" | "backdrop" | "button" | "back";

export interface Panel extends Disposable {
  /** Aborts when the panel closes. */
  readonly signal: AbortSignal;
  /** Close without asking. Callbacks of onBeforeClose do not run. */
  close(): void;
  /** Move the focus into the panel, to an [autofocus] element if it has one.
   * In mount this happens as soon as the panel is shown. */
  focus(): void;
  setTitle(title: string): void;
  /**
   * Handle keys while the panel is in use. Call preventDefault() to stop the
   * default action, such as closing on Escape. A popover also receives the
   * keys typed where the focus was when it opened, in the page or in another
   * panel, and before the editor does: preventDefault() keeps ArrowDown or
   * Enter from the editor. With several popovers opened from one place, the
   * newest gets a key first and the next one only if it was not prevented. From
   * the rest of the page a popover receives only Escape, and only when nothing
   * there has handled it. Keys that belong to an input method composition are
   * not reported, nor is an Enter or Space held down since before the panel
   * opened.
   */
  onKeyDown(callback: (event: KeyboardEvent) => void): Disposable;
  /**
   * Decide whether the user may close the panel, for example to keep a draft.
   * Return false to keep it open, or a promise to ask first:
   *
   *     panel.onBeforeClose(() => !dirty || ctx.ui.confirm({
   *       title: "Discard this card?", danger: true, signal: panel.signal,
   *     }));
   *
   * While a promise is pending, further attempts are ignored, so put a limit on
   * any work you wait for. The panel closes if a callback fails. close(),
   * dispose(), an anchor that is gone, navigation away from a popover and the
   * end of the plugin do not ask: save what must survive those in the dispose()
   * of your mount.
   */
  onBeforeClose(
    callback: (reason: PanelCloseReason) => boolean | Promise<boolean>,
  ): Disposable;
}
export interface PanelOptions {
  /**
   * - "dialog" (default): modal. The page behind it cannot be used.
   * - "popover": the page stays usable and keeps the focus. It closes on
   *   Escape, on a press outside, when another note becomes active and when
   *   its anchor is gone. A dialog of the app that opened later, a menu such as
   *   the slash menu, or a control that uses Escape itself takes that key
   *   first. To keep it open while the user works in the note, return false
   *   from onBeforeClose for "backdrop". Without an anchor it sits in the
   *   bottom corner.
   * - "fullscreen": modal, for large editors.
   * - "auto": a dialog, or a sheet at the bottom edge of a small screen.
   */
  presentation?: "dialog" | "popover" | "fullscreen" | "auto";
  /**
   * Keep a dialog or popover next to a block or any other rectangle in window
   * coordinates, such as the caret:
   *
   *     () => getSelection()?.rangeCount
   *       ? getSelection()!.getRangeAt(0).getBoundingClientRect()
   *       : undefined
   *
   * The callback runs once per frame while the panel is open, so keep it
   * short. The panel closes when it returns undefined, but not while it is in
   * use: the user last worked in it, is pressing something, has a question or
   * picker open above it, or has just been refused closing it. If it throws,
   * the panel stays where it is, and closes in the same way when that goes on
   * for a second.
   *
   * A rectangle of only zeros leaves the panel in place. So does the rectangle
   * of a selection, or of the element that contains it or has the focus, when
   * that is in the panel itself or in a message. The host recognizes it by its
   * edges: if you calculate another one from a selection, return undefined
   * while the selection is not in the text that you mean.
   *
   * A panel at a block closes as soon as the block is gone. A dialog is centred
   * when there is no room next to its anchor, and a popover hides while its
   * anchor is outside the window.
   */
  anchor?: { blockId: string } | (() => DOMRect | undefined);
  /** Move the focus into a popover. Other presentations always do. An autofocus
   * attribute alone does not take the focus from the page. */
  focus?: boolean;
  /** The same as anchor: { blockId }. */
  blockId?: string;
  /** In CSS pixels, at least 260. Narrow windows limit it. */
  width?: number;
  /** Always use a sheet at the bottom edge. "auto" does so when it fits. */
  sheet?: boolean;
  /**
   * Keep what the user types in this panel. If it was not saved, it is back
   * when a panel with the same key opens again, also after a reload or an
   * update of the plugin. A line above the fields says so and offers to start
   * over. If the fields begin with another text by then, it says that too and
   * shows it. The key names what is edited, such as `note:${doc.id}:${block.id}`.
   *
   * Only `panel.close()` and `ui.dismiss()` end the draft, so call them when
   * the text is saved or the user presses Cancel. It stays after Escape, a
   * press outside, `panel.dispose()` and the end of the plugin.
   *
   * It covers text fields, selects, dates and numbers, by their name or
   * aria-label, but never passwords, searches, checkboxes or files. A field
   * that gets its text back fires "input", as if the user had typed it, and a
   * select "change" too. Fire "input" yourself after you fill in a field that
   * should be kept. Drafts are on this device, for this account, and the
   * newest 30 are kept. While there is no room for one, the app asks before the
   * page closes.
   *
   * Hosts without `ctx.env.supports("panel-drafts")` ignore it.
   */
  draft?: string;
}
export interface NotifyOptions {
  /** "error" is announced at once by screen readers. Default: "info". */
  kind?: "info" | "success" | "warning" | "error";
  /**
   * How long to show the message. null keeps it until the user or the plugin
   * closes it. The default is 6 seconds, or 12 for errors and messages with an
   * action. The time does not run out while the user points at the message,
   * the window is hidden or the message waits for room among many others.
   */
  durationMs?: number | null;
  /** A button such as Undo or Retry. Pressing it closes the message. */
  action?: { label: string; run(): unknown };
}
export interface Notice extends Disposable {
  /**
   * Replace the text and start its time again. Without options the kind, time
   * and action stay as they are; options replace all of them. Does nothing
   * once the message is closed.
   */
  update(message: string, options?: NotifyOptions): void;
}
export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** For actions that lose data: marks the button and focuses Cancel. */
  danger?: boolean;
  /** Close the question and resolve to false. */
  signal?: AbortSignal;
}
export interface QuickPickItem<T> {
  label: string;
  detail?: string;
  value: T;
  disabled?: boolean;
}
export interface QuickPickOptions {
  title?: string;
  /** Shown in the search field, which appears above five items. */
  placeholder?: string;
  /** Close the picker and resolve to undefined. */
  signal?: AbortSignal;
}
export interface SandboxOptions {
  /** The document to show, such as untrusted HTML. */
  html: string;
  /** A Permissions Policy for the frame, such as "fullscreen". */
  allow?: string;
}
export interface Sandbox extends Disposable {
  /** Add this to the page. It loads then, and reloads if you move it. */
  readonly frame: HTMLIFrameElement;
  /** Messages posted before the frame is ready are kept for it. */
  readonly port: MessagePort;
  /** Resolves when the document has loaded and has been sent its port.
   * Rejects with "disposed" if the sandbox ends first. */
  readonly ready: Promise<void>;
}
export interface PanelUI {
  /**
   * Open a panel owned by the plugin. It closes when the plugin stops. mount
   * runs before the panel is shown and must be synchronous. An Enter or Space
   * that is still held down when a panel or question opens does nothing in it
   * until the user presses the key again.
   */
  openPanel(
    title: string,
    mount: (el: HTMLElement, panel: Panel) => Disposable,
    options?: PanelOptions,
  ): Panel;
  /** Close the host panel or mobile sheet containing a plugin mount. */
  dismiss(element: HTMLElement): boolean;
  /**
   * Show a message above everything, including dialogs. Messages stack and do
   * not depend on the panel that was open. They close when the plugin stops.
   * The newest is in view and the others wait, so for work on many items show
   * one message and update it.
   */
  notify(message: string, options?: NotifyOptions): Notice;
  /**
   * Ask a question. Resolves to false when the user cancels or closes it, or
   * the plugin stops. The first line of a plain string is its title.
   */
  confirm(question: string | ConfirmOptions): Promise<boolean>;
  /**
   * Hold on to work that is saved nowhere yet. While any plugin does, the app
   * asks before the page or its window closes or reloads, and before the user
   * disables or removes this plugin. The question shows the plugin's name and
   * the label, such as "Drawing “Plan”". Dispose it once the work is saved
   * or given up. It ends when the plugin stops.
   *
   * It does not cover your own panels, which have onBeforeClose, or a phone
   * that ends the app, so also keep a draft in storage.local. For fields in a
   * panel, `draft` in PanelOptions does all of this. Check
   * `ctx.env.supports("unsaved-work")` on older hosts.
   */
  unsavedWork(label: string): Disposable;
  /**
   * Ask for one line of text. Resolves to null when the user cancels or closes
   * it. `draft` keeps the text as in PanelOptions, until the user accepts or
   * cancels.
   */
  input(
    label: string,
    initial?: string,
    options?: { draft?: string },
  ): Promise<string | null>;
  /**
   * Choose one of a few strings. Text after the last " · " is shown as a
   * detail. Use items instead when labels can repeat or contain that sign.
   */
  quickPick(
    options: readonly string[],
    settings?: QuickPickOptions,
  ): Promise<string | undefined>;
  /**
   * Choose an item and resolve to its value. The list shows 100 items at a
   * time, so its length does not matter. For results that depend on the query,
   * pass a function. It runs once with "" and again shortly after typing stops,
   * and its signal aborts when the query changes or the picker closes. The
   * picker does not filter those results. It shows the message of an error and
   * offers to try again.
   */
  quickPick<T>(
    items:
      | readonly QuickPickItem<T>[]
      | ((
          query: string,
          signal: AbortSignal,
        ) =>
          | Promise<readonly QuickPickItem<T>[]>
          | readonly QuickPickItem<T>[]),
    options?: QuickPickOptions,
  ): Promise<T | undefined>;
  /**
   * Show Markdown at the end of `el`, for example the answer of a model. The
   * feature `"markdown-view"` says whether the host has this.
   *
   * The text can be untrusted: HTML in it is shown as code, and pictures from
   * other servers as links, so nothing runs and nothing loads. Math is shown as
   * its source. Elements that an update does not change stay, with what the user
   * selected in them. For screen readers, announce the end of an answer in a
   * status of your own, not each update.
   *
   * It shows the text as it is until the converter has loaded. Links to notes
   * open them, others open a browser, unless `onLink` takes over.
   */
  renderMarkdown(
    el: Element,
    markdown: string,
    options?: { onLink?(link: MarkdownLink): void },
  ): MarkdownView;
  /**
   * Show untrusted HTML in a frame with an origin of its own. Its scripts run,
   * but cannot reach the app, its storage or its cookies. When the document has
   * loaded, it receives one message with the other end of the port:
   *
   *     addEventListener("message", ({ data, ports }) => {
   *       if (data?.type === "connect") ports[0].onmessage = receive;
   *     });
   *
   * Treat what arrives on the port as untrusted. Only the first document gets
   * a port. Dispose the sandbox with the panel that shows it. To allow more,
   * such as forms, add to frame.sandbox before you attach the frame, but never
   * "allow-same-origin".
   *
   * Without options, set frame.srcdoc or frame.src yourself.
   */
  createSandbox(options?: SandboxOptions): Sandbox;
}
