import type { AI } from "./ai.js";
import type { Assets } from "./assets.js";
import type { Auth, ExternalUI } from "./auth.js";
import type { CanvasAccess } from "./canvas.js";
import type { Commands, SelectionAccess } from "./commands.js";
import type { Disposable, Platform } from "./common.js";
import type { AppearanceUI, Controls, SortableOptions } from "./controls.js";
import type { Properties, Tags } from "./doc-metadata.js";
import type { Docs, Workspaces } from "./docs.js";
import type { Editor, EditorUI } from "./editor.js";
import type { ClipboardAccess, Files } from "./files.js";
import type { Network } from "./net.js";
import type {
  Collections,
  Comments,
  CurrentUser,
  Folders,
  Journals,
} from "./organisation.js";
import type { Permissions } from "./permissions.js";
import type { PanelUI } from "./panels.js";
import type { PluginInfo } from "./plugin.js";
import type { PluginServices } from "./plugins.js";
import type { Search } from "./search.js";
import type { Secrets } from "./secrets.js";
import type { I18n } from "./i18n.js";
import type { PluginStorage, Settings } from "./storage.js";
import type { Diagnostics, Tasks, Workers } from "./tasks.js";
import type { Slots, Views } from "./views.js";

export interface PluginUI extends AppearanceUI, PanelUI, EditorUI, ExternalUI {
  controls: Controls;
  /**
   * Lets the user move the items of a list, or between lists, by mouse, by
   * finger and by keyboard: Space picks an item up, the arrow keys move it,
   * Space or Enter drops it and Escape cancels. The host shows where the item
   * would go and tells screen readers; it never moves your elements. Works in
   * panels, settings and custom blocks, right to left too.
   * `supports("sortable")`.
   *
   * Call it once for each container, not after each change: it sees what you
   * draw. Dispose it before you remove the container. Dragging a note or document
   * from the app into your view is `ctx.editor.onTransfer`.
   */
  sortable(container: HTMLElement, options: SortableOptions): Disposable;
  slots: Slots;
  views: Views;
}
/** Passed to activate(). */
export interface PluginContext extends Assets, Workers {
  plugin: PluginInfo;
  /** Your translated texts. Absent on a host without `supports("i18n")`. */
  readonly i18n: I18n;
  readonly ai: AI;
  readonly signal: AbortSignal;
  readonly env: Readonly<{
    platform: Platform;
    affineVersion: string;
    /** The exact contract this plugin declared. A newer host can support
     * several, so use supports() to detect later additions. */
    sdkVersion: "1.0.0";
    /** Whether this host has a named addition. Each addition documents its
     * name; unknown names return false. "errors": PluginError codes. */
    supports(feature: string): boolean;
    /**
     * The app shows a published note, to its owner or to anyone else. Plugins
     * draw their blocks, inline tokens and block actions there. They can read
     * the published notes of that workspace and change nothing: writes reject
     * with "read_only". `docs.open` leads to another of these notes. Menus,
     * slots and views do not appear, and `ui.views.open` throws "unavailable".
     * A reader who has not installed the plugin sees the fallback text of its
     * blocks.
     *
     * It is `false` until the note has loaded and can change, so read it when
     * you need it. A host without `supports("published-pages")` leaves it out.
     */
    readonly shared: boolean;
    /** The version behind each module that a renderer can import from the
     * app, by import path: `env.modules["react-dom"]`. SDK 1.0.0 promises at
     * least the versions in docs/shared-modules.md and the same major. A host
     * without `supports("modules")` leaves this out. */
    modules: Readonly<Record<string, string>>;
  }>;
  /** The console, with this plugin's ID before each message. */
  log: Console;
  canvas: CanvasAccess;
  tasks: Tasks;
  diagnostics: Diagnostics;
  subscriptions: Disposable[];
  /** Run `fn` when the plugin stops, or earlier through the returned object.
   * `diagnostics.snapshot().resources` counts these by label. */
  onDispose(fn: () => void, label?: string): Disposable;
  clipboard: ClipboardAccess;
  files: Files;
  commands: Commands;
  selection: SelectionAccess;
  /** Keys, typed text, completions, pastes and drops in notes. */
  editor: Editor;
  settings: Settings;
  storage: PluginStorage;
  secrets: Secrets;
  auth: Auth;
  workspaces: Workspaces;
  docs: Docs;
  tags: Tags;
  properties: Properties;
  search: Search;
  journals: Journals;
  folders: Folders;
  collections: Collections;
  user: CurrentUser;
  comments: Comments;
  ui: PluginUI;
  net: Network;
  permissions: Permissions;
  plugins: PluginServices;
}
