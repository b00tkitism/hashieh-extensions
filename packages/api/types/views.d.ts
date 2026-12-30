import type { Disposable } from "./common.js";
import type { Mount } from "./mount.js";

/**
 * Every place where a plugin can add UI, with the props its mount receives.
 * Props are JSON. When one changes, the host calls the view's `update`, or
 * mounts it again if it has none. No slot exists on the Edgeless canvas; use
 * editor commands, canvas or ui.openPanel there.
 */
export interface SlotProps {
  /** The main sidebar. On mobile, the Plugins sheet of every page. */
  "app.sidebar": {};
  /**
   * A tab beside a note, named after the declaration. On mobile, a section in
   * that note's Plugins sheet. The next note arrives through `update`. The tab
   * is removed when the user picks another one; declare a sidebar view with
   * `keepMounted` for work that has to go on.
   */
  "doc.sidebar": { docId: string; workspaceId: string };
  /** Development builds only. Deployments can use settings.registerSection. */
  settings: {};
  /**
   * Over one rendered page of a PDF. The layer ignores the pointer until an
   * element in it sets `pointer-events: auto`. Resizing the viewer updates
   * `transform`; the layer stays while the page is drawn again.
   */
  "viewer.pdf.overlay": {
    blobId: string;
    /** Counted from 0. */
    page: number;
    /** Page size in PDF units. */
    width: number;
    height: number;
    /** CSS matrix from PDF units to pixels: [scaleX, 0, 0, scaleY, 0, 0]. */
    transform: number[];
  };
}
export type SlotName = keyof SlotProps;

export interface Slots {
  /** Fill a slot, named as in the manifest's `slot` field. */
  register<K extends SlotName>(
    slot: K,
    mount: Mount<SlotProps[K]>,
  ): Disposable;
  /**
   * Fill the slot declared with this `id`. Use it when a manifest declares
   * several entries for one slot, and annotate the props yourself:
   * `(el, { docId }: SlotProps["doc.sidebar"]) => …`.
   */
  register<
    Props extends object = Record<string, unknown>,
    Id extends string = string,
  >(
    id: Id & (Id extends SlotName ? never : unknown),
    mount: Mount<Props>,
  ): Disposable;
  /** The same, taking the props from a slot: `register<"doc.sidebar">(id, …)`. */
  register<K extends SlotName>(
    id: string,
    mount: Mount<SlotProps[K]>,
  ): Disposable;
}

/** A route below a declared main view, available with view-routes. */
export interface ViewRoute {
  /** Up to eight nonempty opaque IDs, each up to 128 UTF-16 units. */
  path?: readonly string[];
  /** A string map. These values appear in history and copied links. */
  params?: Record<string, string>;
}

/** What a view can ask of the page or tab that shows it. */
export interface ViewHandle {
  /**
   * Aborts when this view is removed: the user left it, the plugin stopped, or
   * the view starts over. Pass it to requests that serve only this view.
   */
  readonly signal: AbortSignal;
  /**
   * False while a sidebar view stays alive out of sight: behind another tab, in
   * a closed sidebar, or in a pane of a split view that is not in use.
   */
  readonly visible: boolean;
  onDidChangeVisibility(fn: (visible: boolean) => void): Disposable;
  /**
   * Name the page or tab after its content, up to 200 characters. An empty
   * title brings back the one in the manifest.
   */
  setTitle(title: string): void;
  /**
   * Replace the whole main-view address, including its parameters. Pass
   * history "push" to add a step for Back. A missing path goes to the root.
   * Check env.supports("view-routes"). Sidebar views return "unavailable".
   */
  setRoute(route: ViewRoute, options?: { history?: "replace" | "push" }): void;
  /**
   * Ask before leaving this main view with a pending edit. Covers changing
   * address in this pane and the same page-close cases as ui.unsavedWork.
   * Dispose on save. One active hold per mount. Keep a recoverable draft
   * separately for shutdown, loss of access and other forced closures.
   */
  unsavedWork(label: string): Disposable;
  /**
   * Record where the user is, so that Reload, Back and a copied link lead here
   * again. Replaces all parameters; the view gets them through `update` too.
   *
   * "push" adds a step for Back, for example on opening an item. The default,
   * "replace", does not. Sidebar views have no address and ignore it.
   *
   * Throws "invalid" for values that are not strings, and "limit" above about
   * 4,000 encoded characters. After the view was removed, this and `setTitle`
   * do nothing.
   */
  setParams(
    params: Record<string, string>,
    options?: { history?: "replace" | "push" },
  ): void;
}

export interface ViewProps {
  /**
   * What the view was opened with. A main view reads them from its address,
   * which can be old or made by anyone: check them.
   */
  params: Record<string, string>;
  /** Specific to this update. Check env.supports("view-routes"). */
  route: {
    /** Empty in the root of a view and in sidebars. */
    readonly path: readonly string[];
    /** Aborts on the next update, loss of this resource or unmount. */
    readonly signal: AbortSignal;
    /**
     * Remove the view and its title. Show the host's generic missing or
     * denied notice with Retry. A call from an older update does nothing.
     */
    unavailable(): void;
  };
  workspaceId: string;
  /**
   * The note beside a sidebar view, once the plugin can use it. While the next
   * note loads, this is still the previous one. Main views get none.
   */
  docId?: string;
  /** The same object until the view starts over. */
  view: ViewHandle;
}

/**
 * Pages and tabs of the plugin's own, declared in `contributes.views`.
 *
 * ```json
 * "views": [
 *   { "id": "words.board", "title": "Word board" },
 *   { "id": "words.chat", "title": "Word chat", "location": "sidebar",
 *     "keepMounted": true }
 * ]
 * ```
 *
 * A main view has an address, so Reload, Back, links and tabs work as for a
 * note, on every platform. If the plugin is missing, off, waiting for approval
 * or broken, the page says so. Developer builds may offer settings. A sidebar view is a
 * tab beside each note, and part of the Plugins sheet on mobile. Each pane of a
 * split view has its own, with its own parameters and title, so one view can be
 * mounted more than once. The user can open every declared view; that starts
 * the plugin.
 *
 * The element fills its place and scrolls. For an app-like view, give the
 * content `height: 100%` and scroll inside it.
 *
 * Available with `env.supports("views")`.
 */
export interface Views {
  /** Call this while activating, or the page reports an unknown view. */
  register(id: string, mount: Mount<ViewProps>): Disposable;
  /**
   * Absolute link to this extension's main view in the current workspace.
   * Check env.supports("view-routes"). A link grants no access. Never put
   * private data in route parameters. Only a declared main view can be linked.
   */
  link(id: string, route?: ViewRoute): string;
  /**
   * Show one of this plugin's views.
   *
   * `at` applies to main views. "beside" is the split view of the desktop app
   * and a new tab in browsers. "new-tab" needs a click in browsers, or they
   * block it. On mobile every view opens in place. A sidebar view opens beside
   * the note in use, and keeps its parameters if you pass none.
   *
   * Opening a view closes the settings and the command palette, and a main view
   * also closes a preview or the Plugins sheet, so that the user sees it. Throws
   * "unavailable" and changes nothing while another dialog covers the page, such
   * as a question of the app or one of `ui.openPanel`: close yours first. Also
   * for a sidebar view when no note is open or a preview covers the sidebar, and
   * for every view on a published page. "invalid" and "limit" are as for
   * `setParams`.
   *
   * A link with `target="_blank"` to the address of a main view opens it in
   * place as well, unless your code calls `preventDefault()` on the click. While
   * another dialog covers the page, it opens in a new tab.
   */
  open(
    id: string,
    options?: ViewRoute & {
      at?: "active" | "beside" | "new-tab";
    },
  ): void;
}
