import type { DatabaseActions } from "./database-actions.js";
import type { MobileActions } from "./mobile-actions.js";
import type { NativePreviews } from "./native-previews.js";
import type { ContextMenus } from "./context-menus.js";
import type { StructuredRecords } from "./structured-records.js";
import type { FeatureCompatibility } from "./compatibility.js";
import type { PersistentAnchors } from "./anchors.js";
import type { AIConversations } from "./ai-conversations.js";
import type { DirectoryAccess } from "./directories.js";
import type { NativeActions } from "./native-actions.js";
import type { Integrations } from "./integrations.js";
import type { SystemShortcuts } from "./system-shortcuts.js";
import type { Calendar } from "./calendar.js";
import type { DesktopBackups } from "./desktop-backups.js";
import type { SyncDiagnostics } from "./sync-diagnostics.js";
import type { AccessibilityUI } from "./accessibility.js";
import type { AllDocs } from "./all-docs.js";
import type { DocumentHeader } from "./document-header.js";
import type { WorkbenchLayouts } from "./workbench-layout.js";
import type { SidebarTrees } from "./sidebar-tree.js";
import type { WorkbenchNavigation } from "./workbench-navigation.js";
import type { DatabaseDiscovery } from "./database-discovery.js";
import type { DatabaseInteraction } from "./database-interaction.js";
import type { AccessControl } from "./access.js";
import type { PublicLinks } from "./public-links.js";
import type { DocumentAccess } from "./document-access.js";
import type { Membership } from "./membership.js";
import type { Inbox } from "./inbox.js";
import type { PageFind } from "./find-in-page.js";
import type { NoteBacklinks } from "./backlinks.js";
import type { NativeTransfer } from "./native-transfer.js";
import type { PDFInteraction } from "./pdf.js";
import type { Attachments } from "./attachments.js";
import type { BlockActions } from "./block-actions.js";
import type { RichTables } from "./rich-tables.js";
import type { InlineObjects } from "./inline-objects.js";
import type { NativeEmbeds } from "./native-embeds.js";
import type { DocumentOutline } from "./outline.js";
import type { AppearanceSettings } from "./note-appearance.js";
import type { Mentions } from "./mentions.js";
import type { PageHistory } from "./page-history.js";
import type { People } from "./people.js";
import type { InvitationLinks } from "./invitation-links.js";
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
  Templates,
  Favorites,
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

export interface PluginUI extends AccessibilityUI, AppearanceUI, ContextMenus, DatabaseActions, SidebarTrees, PanelUI, EditorUI, ExternalUI {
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
    sdkVersion: "1.0.0" | "1.1.0";
    /** Whether this host has a named addition. Each addition documents its
     * name; unknown names return false. "errors": PluginError codes. */
    supports(feature: string): boolean;
    /** Check capability-compatibility first. All supplied features must be available. */
    compatibility(features: readonly string[]): FeatureCompatibility;
    /**
     * The app shows a published note, to its owner or to anyone else. Plugins
     * draw their blocks, inline tokens and block actions there. They can read
     * the published notes of that workspace. Document writes reject with
     * "read_only". Reads of workspace values, local collections and cached
     * files reject with "permission_denied". User storage is "unavailable".
     * Workspace schedules pause and workspace locks reject with
     * "permission_denied". `docs.open` leads to another published note. Menus,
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
  /** Separate record permissions. Check supports("structured-records"). */
  records: StructuredRecords;
  secrets: Secrets;
  auth: Auth;
  workspaces: Workspaces;
  access: AccessControl;
  publicLinks: PublicLinks;
  documentAccess: DocumentAccess;
  invitationLinks: InvitationLinks;
  membership: Membership;
  history: PageHistory;
  sync: SyncDiagnostics;
  conversations: AIConversations;
  directories: DirectoryAccess;
  nativeActions: NativeActions;
  integrations: Integrations;
  systemShortcuts: SystemShortcuts;
  calendar: Calendar;
  backups: DesktopBackups;
  mobile: MobileActions;
  previews: NativePreviews;
  allDocs: AllDocs;
  documentHeader: DocumentHeader;
  databaseDiscovery: DatabaseDiscovery;
  databaseInteraction: DatabaseInteraction;
  workbench: WorkbenchNavigation & WorkbenchLayouts;
  inbox: Inbox;
  mentions: Mentions;
  people: People;
  docs: Docs;
  tags: Tags;
  properties: Properties;
  search: Search;
  journals: Journals;
  folders: Folders;
  transfer: NativeTransfer;
  pdf: PDFInteraction;
  attachments: Attachments;
  blockActions: BlockActions;
  nativeEmbeds: NativeEmbeds;
  inline: InlineObjects;
  /** Inspect and edit individual table cells and their layout. Requires rich-tables. */
  tables: RichTables;
  anchors: PersistentAnchors;
  outline: DocumentOutline;
  backlinks: NoteBacklinks;
  find: PageFind;
  appearance: AppearanceSettings;
  templates: Templates;
  favorites: Favorites;
  collections: Collections;
  user: CurrentUser;
  comments: Comments;
  ui: PluginUI;
  net: Network;
  permissions: Permissions;
  plugins: PluginServices;
}
