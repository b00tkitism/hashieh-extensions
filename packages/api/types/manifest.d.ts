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
  sdkVersion: "1.0.0";
  /**
   * The format of the saved settings, 1 by default. Versions of the plugin with
   * the same number share their settings. Raise it only when an older version
   * could not read the new ones any more, for example because a setting has
   * another type or name. A new setting is no reason. See
   * PluginModule.migrateSettings.
   */
  settingsVersion?: number;
  engines?: { affine: string };
  tier: "stable" | "internals";
  main: "dist/renderer.js";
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
