import type { AIToolSchema } from "./ai-tools.js";
import type { Command } from "./commands.js";
import type { Platform } from "./common.js";
import type { SlotName } from "./views.js";

/**
 * What the host lets a plugin do, shown to the user before installation.
 * Reading notes stored on the device needs no capability.
 */
export type Capability =
  /** Change notes and other synced data. */
  | "workspace.write"
  /** Use storage.device, storage.local, storage.workspace and storage.blobs. */
  | "storage"
  /** Contact servers with net.fetch and net.connect. See `hosts`. */
  | "net"
  /** Send text to AFFiNE AI. */
  | "ai.generate"
  /** Offer tools to AFFiNE chat. */
  | "ai.tools"
  /** Read workspace settings, roles and permitted actions. Seeing other members also requires members.read. */
  | "access.read"
  /** Ask to permanently delete a note in Trash. Each deletion requires your confirmation. */
  | "docs.delete"
  /** Read publication status and list published notes in the current workspace. */
  | "links.read"
  /** Ask you to publish a note, change its public display mode or revoke its link. */
  | "links.publish"
  /** Ask you to copy a published note link to the clipboard. */
  | "links.copy"
  /** Read who can use a note, their document permissions and the applicable defaults. */
  | "grants.read"
  /** Ask you to grant, change or remove direct access to one note. */
  | "grants.manage"
  /** See whether a workspace invitation link is active and when it expires. */
  | "invites.read"
  /** Ask you to create, replace or revoke a workspace invitation link. */
  | "invites.manage"
  /** Ask you to copy a workspace invitation link to the clipboard. */
  | "invites.copy"
  /** Read pending workspace invitations and requests to join, including names, roles and dates. */
  | "membership.read"
  /** Ask you to confirm each invitation before sending it to one email address. */
  | "membership.invite"
  /** Ask you each time before approving or declining a request, cancelling an invitation, removing a member or changing a role. */
  | "membership.manage"
  /** See earlier content and its authors, open read-only previews and compare versions. */
  | "history.read"
  /** Ask you each time before restoring an earlier note for everyone with access. */
  | "history.restore"
  /** Ask for your approval each time it receives a file showing all or part of a whiteboard, including frame and group contents. */
  | "canvas.export"
  /** Read the current page, region and selected text in an open PDF, with separate write permission required for annotations. */
  | "pdf.read"
  /** Ask each time to copy blocks or your selection to the system clipboard, including formatting, references and attached files. */
  | "clipboard.copy"
  /** Ask each time to print a page or save a PDF, image or archive to a destination you choose on this device. */
  | "notes.export"
  /** Ask for your approval each time it creates notes in this workspace from an archive you select. */
  | "notes.import"
  /** See which workspace panels are open and how views are arranged. */
  | "workbench.read"
  /** Open workspace pages and show or hide sidebars. */
  | "workbench.navigate"
  /** Focus, move, split or resize workspace views and ask before closing them. */
  | "workbench.manage"
  /** Open approved app settings and show sections for this extension’s own preferences. */
  | "settings.open"
  /** Request a workspace choice and ask before switching to it. */
  | "workspaces.open"
  /** Ask you to create an empty workspace on this device or a server you choose. */
  | "workspaces.create"
  /** Read connection, pending changes and delivery status for this workspace and authorized notes. */
  | "sync.read"
  /** Ask you before retrying an approved note save or refreshing workspace synchronization. */
  | "sync.retry"
  /** Read the current workspace name, icon, ownership and effective settings. */
  | "workspaces.profile"
  /** Read storage usage, capacity and attachment limits for your account and the current workspace. */
  | "storage.limits"
  /** Ask each time to save a full local backup, including files, trash and extension records, to a destination you choose. */
  | "workspaces.export"
  /** Ask you to choose and approve each backup import or archive recovery into a new local workspace. */
  | "workspaces.import"
  /** Read enabled calendar names and busy times while keeping event names, guests and locations private. */
  | "calendar.read"
  /** Ask you to approve each new or changed keyboard shortcut that runs a command from any app while this workspace stays open. */
  | "shortcuts.system"
  /** Check whether a supported service is connected to this workspace while keeping credentials in the app. */
  | "integrations.read"
  /** Ask to retrieve material from a connected service for you to review and select before any notes change. */
  | "integrations.sync"
  /** Request approval for each app link, shortcut, tray command or badge, with confirmation before links and launcher shortcuts run. */
  | "native.actions"
  /** Ask you to approve access to one file you sent to the app through the Android share sheet. */
  | "files.shared"
  /** Read and watch files in a folder you choose across sessions until you turn off access and the app forgets the extension’s saved folders. */
  | "files.directory"
  /** Read chat text you select and approve, reopen that chat and learn when it opens, closes or changes. */
  | "ai.conversations"
  /** Offer context, draft text and previews in chat so you can choose what to add and what to send. */
  | "ai.interface"
  /** Read records of this extension that you can access in the open workspace. */
  | "records.read"
  /** Export this extension’s records, references and files from the open workspace after your approval. */
  | "records.export"
  /** Create and edit records of this extension within your workspace permissions. */
  | "records.write"
  /** Set the fields and validation rules for this extension in the current workspace. */
  | "records.manage"
  /** Review and change access to this extension’s shared records with a workspace administrator’s confirmation. */
  | "records.authorize"
  /** Read files attached to the record fields you can view. */
  | "records.files.read"
  /** Save files for attachment to records you are allowed to edit. */
  | "records.files.write"
  /** Save selected data owned by this extension to an archive after your approval. */
  | "storage.export"
  /** Ask to restore missing entries from a selected archive to this extension. */
  | "storage.import"
  /** Read permitted earlier record values and the accounts that changed them. */
  | "records.history"
  /** Share or remove approved record views for people with access. */
  | "records.share"
  /** Remove approved records and their attached files after you review each deletion. */
  | "records.delete"
  /** Keep pending record edits for this account on this device until you review or discard them. */
  | "records.drafts"
  /** Keep selected shared records available during a brief disconnection on this device. */
  | "records.offline"
  /** Save reviewed synchronization positions and link authorized records to external identifiers. */
  | "records.sync"
  /** Propose record changes or review requests from other members and confirm each decision here. */
  | "records.approve"
  /** Review scheduled actions that can read or change records while all your devices are offline. */
  | "records.jobs"
  /** Review connections to services approved for this workspace and choose which record fields they can use. */
  | "records.connections"
  /** Allow reviewed record alerts for members who choose to receive them. */
  | "records.notify"
  /** Review and manage external submission endpoints that create records on your behalf. */
  | "records.submissions"
  /** Read title, table cell and database cell text as you type to suggest changes that still require write permission. */
  | "editor.fields"
  /** See which notes are open in editors and previews, their view modes and which one has focus. */
  | "editor.observe"
  /** Read potentially private mention and link searches as you type and suggest items to insert. */
  | "editor.suggest"
  /** Ask you to review the address and approve each new or changed website preview. */
  | "embeds.external"
  /** See what you type in global search and offer results, previews, filters and actions. */
  | "search.provide"
  /** See your personal display settings across all your workspaces. */
  | "appearance.read"
  /** Ask before changing personal display settings across all your workspaces. */
  | "appearance.manage"
  /** See your personal template selections and automatic use in this workspace. */
  | "templates.read"
  /** Ask you before changing your personal page or journal template settings. */
  | "templates.manage"
  /** Add, remove and reorder items in your personal favorites. */
  | "favorites.write"
  /** Allow only approved notes and actions for up to 15 minutes or until you switch this permission off. */
  | "notes.scoped"
  /** Read only notes you choose in another workspace for up to 15 minutes and ask before copying a note or its files here. */
  | "workspaces.cross"
  /** Read the titles, tags, properties and favorite status of notes available to you. */
  | "notes.read"
  /** Ask you before inserting a mention and notifying a member in a note or comment. */
  | "mentions.notify"
  /** Read notifications and unread counts for the active account in this workspace. */
  | "inbox.read"
  /** Mark individual notifications as read on all your devices. */
  | "inbox.write"
  /** See the names and pictures of the other members of a workspace. */
  | "members.read"
  /** Read the comments on notes. */
  | "comments.read"
  /** Add, change, resolve and remove comments as the user. */
  | "comments.write";

export interface ChangelogEntry {
  version: string;
  /** YYYY-MM-DD. */
  date?: string;
  /** Plain text, up to 2,000 characters. */
  notes: string;
  /** Users have to act, or lose something they had. */
  breaking?: boolean;
}

/** A place in the app that one plugin fills with its own UI. */
export interface SlotDeclaration {
  /** Starts with the plugin ID or its last segment, then a dot. */
  id: string;
  slot: SlotName;
  title: string;
}

/** A page or tab of the plugin's own. See {@link Views}. */
export interface ViewDeclaration {
  id: string;
  title: string;
  /** SVG path data, 24 by 24 view box. */
  icon?: string;
  /**
   * "main", the default, fills a page with an address of its own. "sidebar"
   * adds a named tab beside every note.
   */
  location?: "main" | "sidebar";
  /**
   * Keep a sidebar view alive after its first visit, while the user looks at
   * another tab, closes the sidebar or goes to another note. Pause expensive
   * work while `view.visible` is false. A main view is always removed when the
   * user leaves its page.
   */
  keepMounted?: boolean;
}

/**
 * A tool for AFFiNE chat, shown to the user before installation. Chat offers it
 * before the plugin has started, and the first call starts the plugin. The host
 * must support "ai-tool-context"; older ones ignore this and list tools once
 * the plugin runs.
 *
 * `activate` registers the tool with the same ID, description, kind, editor,
 * network and inputSchema. If a plugin declares any tool, it cannot register
 * others. At most 16.
 */
export interface AIToolDeclaration {
  id: string;
  /** For the model and the user, up to 400 characters. */
  description: string;
  /** "propose-edit" needs `workspace.write`. Hosts without
   * `supports("ai-review")` refuse a plugin that declares "propose-action". */
  kind: "read" | "propose-edit" | "propose-action";
  /** "workspace" offers a "read" tool without an open note too. Hosts without
   * `supports("ai-chat-surfaces")` refuse a plugin that sets this. */
  scope?: "document" | "workspace";
  /** Offer it only in this view. */
  editor?: "page" | "edgeless";
  /** The tool contacts servers. Needs `net`. */
  network?: boolean;
  /**
   * Leave it out only if the tool takes no arguments. That means an object
   * without properties, and `registerTool` then needs exactly
   * `{ type: "object", properties: {}, required: [], additionalProperties: false }`.
   * A tool with arguments repeats its schema here, or `registerTool` fails.
   */
  inputSchema?: AIToolSchema;
}

/**
 * The contents of affine-plugin.json. Unknown fields are errors at every
 * level. `hashieh-plugin doctor` reports every problem, and names each field
 * that is accepted before a host acts on it. Those are marked "No effect yet".
 *
 * Command, slot, view and AI tool IDs start with the plugin ID or its last
 * segment, then a dot: org.example.words can use "words.count". Two plugins
 * can still share a last segment. If both declare the same command, the host
 * asks the user to disable one before enabling the other. Use the full plugin
 * ID to rule that out.
 */
export interface Manifest {
  /** For editors: "./node_modules/@hashieh-ext/api/affine-plugin.schema.json". */
  $schema?: string;
  id: string;
  name: string;
  description?: string;
  /**
   * Text for this release, up to 2,000 characters, or one entry per release.
   * With entries, an update shows only those after the approved version.
   */
  changelog?: string | ChangelogEntry[];
  /** SVG path data, 24 by 24 view box. */
  icon?: string;
  /**
   * Shown to users as what the publisher says, not as checked. `author`,
   * `homepage`, `repository` and `license` appear in the approval dialog and
   * in the plugin's details.
   */
  author?: { name: string; url?: string };
  /** An HTTPS address. */
  homepage?: string;
  /** An HTTPS address. */
  repository?: string;
  /** An SPDX expression such as "MIT". */
  license?: string;
  /**
   * Raw 32-byte Ed25519 public key in base64. Sign releases with
   * `hashieh-plugin sign`. Once a user approves a signed release, the app
   * expects later ones to be signed with this key. It does not prove who you
   * are. A key without a signature has no effect.
   */
  publisherKey?: string;
  version: string;
  sdkVersion: "1.0.0" | "1.1.0";
  /** SDK 1.1.0. Required host API features, distinct from permissions.
   * Clients missing any keep the release off and preserve shared content. */
  requiredFeatures?: string[];
  /**
   * The format of the saved settings, 1 by default. Versions of the plugin with
   * the same number share their settings. Raise it only when an older version
   * could not read the new ones any more, for example because a setting has
   * another type or name. A new setting is no reason. See
   * PluginModule.migrateSettings.
   */
  settingsVersion?: number;
  engines?: { affine: string };
  /** The isolated tier only accepts a typed JSON program. See IsolatedManifest. */
  tier: "stable" | "internals" | "isolated";
  main: "dist/renderer.js" | "dist/program.json";
  platforms: Platform[];
  /** The plugin does not work without these. */
  capabilities?: Capability[];
  /**
   * The user is asked for these when the plugin calls `permissions.request`.
   * Until then, methods that need one fail with `permission_denied`.
   */
  optionalCapabilities?: Capability[];
  /**
   * Servers that `net` may contact, in lower case without a scheme:
   * "api.example.org", "*.example.org" for its subdomains, or "*" for servers
   * the user enters, which the host asks about one by one. Add ":8443" for
   * another port. Shown before the installation and after changes. Without this
   * field, the host asks about every server. Needs the net capability.
   */
  hosts?: string[];
  /**
   * When to activate. Running a declared command always activates its owner.
   * onSlot takes a slot name or one of this plugin's slot IDs. onCommand and
   * onBlock can name something that a dependency or AFFiNE provides. Showing
   * a declared slot or view, or a call of a declared AI tool, starts its plugin
   * without an entry here. onAITool lets a plugin start with a tool of its own that is called.
   */
  activation?: (
    | "onStartup"
    | "onDoc"
    | "onWorkspace"
    | `on${"Block" | "Slot" | "Command" | "View" | "AITool"}:${string}`
  )[];
  dependencies?: Record<string, string>;
  /** Observed only while active. Does not install or activate the provider. */
  optionalDependencies?: Record<string, string>;
  /**
   * Translations by language tag, such as { "fa": "locales/fa.json" }. The
   * first is the fallback. A whole string "%key%" in a name, description,
   * title or alias shows the text of that key; see `ctx.i18n`.
   */
  locales?: Record<string, string>;
  /**
   * Files under assets/ that a start does not read. Get them with
   * `ctx.readAsset`; `ctx.assetUrl` refuses them.
   */
  lazyAssets?: string[];
  contributes?: {
    commands?: Command[];
    slots?: SlotDeclaration[];
    /** No effect yet. */
    views?: ViewDeclaration[];
    aiTools?: AIToolDeclaration[];
    /** A JSON Schema file that describes an object. */
    settings?: { $ref: string };
    /** Each starts with the plugin ID and a colon. */
    blockFlavours?: string[];
    /** Use plugin.id.field names for new attributes. */
    inlineAttributes?: string[];
  };
}
