import type { Blobs } from "./blobs.js";
import type { ChangeSource } from "./changes.js";
import type { Disposable, Json, Workspace } from "./common.js";
import type { WatchesDelivery } from "./delivery.js";
import type { LocalStorage } from "./local.js";
import type { StorageArchives } from "./storage-archives.js";

export interface StorageMap {
  get(key: string): Json | undefined;
  set(key: string, value: Json): void;
  delete(key: string): void;
}
/**
 * Values by name, with one shape for this device, this account and the whole
 * workspace. Hosts without `transact`, `clear` and `canWrite` answer false to
 * `ctx.env.supports("storage-transactions")`.
 *
 * In synced storage each key merges on its own, and of two values that people
 * give the same key at the same time only one stays. So keep one key for each
 * item, such as `card:<id>`, and not a list of items under one key. If several
 * people can change one item at once and nothing may be lost, give each writer a
 * key, such as `vote:<item>:<user>`, and combine them when you read. For text
 * that several people type in, use `DocHandle.sharedText`.
 */
export interface ObservableStorage extends StorageMap {
  entries(): Record<string, Json>;
  /**
   * Whether `set` works now. False without the capability, while a member can
   * only read the workspace, and while there is no such storage, for example
   * before a workspace opens. It is not only for owners and admins.
   */
  readonly canWrite: boolean;
  /**
   * Fires with the new value when `canWrite` changes: the user's role changes,
   * a permission is allowed or taken away, or a workspace closes or opens.
   * Read `canWrite` once first, it is not called with the current value. Use it
   * to enable and disable what saves, such as a "Save view" button. Check
   * `ctx.env.supports("storage-writable")` on older hosts.
   */
  onDidChangeWritable(fn: (writable: boolean) => void): Disposable;
  /**
   * Make several changes as one: with one check, one event and one update, so
   * nobody sees half of them. Reads inside see what was just written. `fn` must
   * be synchronous, and calls cannot be nested. If it throws, nothing changes.
   * Only the storage it is called on takes part.
   */
  transact(fn: () => void): void;
  /** Delete every key of this plugin in this storage, as one change. */
  clear(): void;
  /**
   * `local` is false for a change from another device or member, and for one
   * from another window.
   */
  onDidChange(
    fn: (keys: string[], change: { local: boolean }) => void,
  ): Disposable;
}
/** `watchDelivery` starts again from zero when another workspace opens. */
export interface WorkspaceStorage extends ObservableStorage, WatchesDelivery {}
/**
 * `watchDelivery` starts again from zero when another workspace opens or
 * another account signs in.
 */
export interface UserStorage extends ObservableStorage, WatchesDelivery {}
/**
 * This plugin's synced data for each block.
 *
 * AFFiNE keeps records with their block. Copies, including "Duplicate", get
 * independent records under the new block ID. Changing a block's type, such as
 * paragraph to list, also gives it a new ID and moves its records there in the
 * same Undo step. When blocks merge, for example into one code block or when
 * Backspace joins two lines, the result keeps this plugin's records from the
 * first block that has any. Clearing a block and then removing it deletes its
 * records. A block that the user inserts on a blank line, for example from the
 * slash menu, takes the place of that line and its records.
 *
 * Records are also on the clipboard, for a whole block and for the whole text of
 * a line. Pasted on an empty line, the text brings them along, in place of those
 * that this plugin has for that line. A part of a line, or a paste into other
 * text, brings only text. When the user cuts the text of a line, the empty line
 * stays with its records.
 *
 * Enter at the start of a block adds a blank block above it, so the text keeps
 * its block ID and records. Enter elsewhere leaves them on the first part. An AI
 * edit that rewrites a block keeps them too.
 *
 * Restoring a version from Page History restores the records of that version.
 */
export interface DocRecords {
  /** Independent keys even for concurrent first writes. */
  records(
    id: string,
  ): StorageMap & { keys(): string[]; entries(): Record<string, Json> };
  /**
   * Follows one block until the note closes, also through deletion and Undo.
   * While the block is gone there are no events. A reset invalidates all keys,
   * for example when the block comes back or a snapshot was restored.
   *
   * Records of a deleted block are cleared with it. If another device wrote one
   * at the same time, the app removes it later, after at least 30 minutes.
   */
  watchRecords(
    id: string,
    callback: (event: {
      keys: string[];
      local: boolean;
      reset: boolean;
      source: ChangeSource;
      /** This plugin made the change on this device. */
      self: boolean;
    }) => void,
  ): Disposable;
}
export interface SharedTextEdit {
  start: number;
  /** What is there now. Rejects with `stale` if it is something else. */
  expected: string;
  replacement: string;
}
export interface SharedTextEvent {
  /** The whole text after the change. */
  value: string;
  /**
   * What was replaced, from start to end. Every `start` counts from the text
   * before the event, as in the changes of common code editors. Move your caret
   * by the changes before it, so that it stays with the text around it.
   */
  changes: { start: number; removed: number; inserted: string }[];
  local: boolean;
  source: ChangeSource;
  /** This plugin made the change on this device. */
  self: boolean;
}
/** Text that several people can type in at the same time, see `sharedText`. */
export interface SharedText {
  /** Empty if nobody has written anything. */
  readonly value: string;
  /** Inside `transact`. All positions refer to the text before these edits. */
  edit(edits: SharedTextEdit[]): void;
  /**
   * Inside `transact`. Change the text to this value by replacing only the part
   * that differs, for example after each `input` event of a text area.
   */
  set(value: string): void;
  /**
   * Called after every change, also by Undo and when the block is deleted, which
   * empties the text, or comes back. Ends when the note closes.
   */
  onDidChange(callback: (event: SharedTextEvent) => void): Disposable;
}
export interface DocTexts {
  /**
   * Plain text beside a block, for example a caption, a formula or a script.
   * People can edit it at the same time, also offline: everyone's changes are
   * merged character by character, even the first ones. A record would keep only
   * one of two versions. Use it for each text and not for lists; keep one record
   * for each item of a list.
   *
   * `key` is a name of up to 256 characters. Do not make up new names for
   * passing things, because every name stays in the note. The text belongs to
   * the block like records do: it follows copies, type changes, snapshots and
   * Page History, takes part in Undo and goes away with the block. When blocks
   * merge, the result keeps records and texts of the same block.
   *
   * Check `ctx.env.supports("shared-text")` on older hosts.
   */
  sharedText(blockId: string, key: string): SharedText;
}
/**
 * Settings of this plugin. "user" settings, the default, stay on this device
 * and belong to one account, like PluginStorage.device. They do not follow the
 * user to other devices; keep what should in PluginStorage.user. "workspace"
 * settings sync to everyone in the workspace. Members who change different
 * settings at the same time both keep their change. For the same setting the
 * last change counts, as a whole.
 *
 * What you read always fits the `settings` schema of the manifest: a saved value
 * that it rejects reads as the one from an older `settingsVersion` or as its
 * default, and stays saved until that setting changes. Defaults are never saved. Versions of the plugin with the same
 * `settingsVersion` in the manifest share their settings, and
 * `PluginModule.migrateSettings` can convert those of a lower one.
 *
 * `set` rejects with `invalid` if the schema does not allow the value. A setting
 * with `format: "secret"` is not here but in PluginContext.secrets, under its
 * name, and `get`, `set` and `onDidChange` reject its name with `invalid`.
 */
export type SettingsDestination =
  | { page: "appearance" | "shortcuts" | "about" | "extensions" }
  | { page: "section"; id: string };

export type SettingsSection = {
  id: string;
  title: string;
  description?: string;
  /** Distinct non-secret property names from the extension's settings schema. */
  keys: string[];
};

/** A single-use edit on this replica, bound to the active account and selected scope. */
export interface PreferenceEdit {
  readonly value: Json | undefined;
  readonly source: "user" | "workspace" | "default" | "unset";
  /** A changed value or source, lost scope or a used edit fails with stale. */
  set(value: Json): void;
  /** Remove a saved override. The schema must still validate. */
  reset(): void;
}

export interface Settings {
  /** Check preference-edits. Shared writes require workspace.write and native write access. */
  edit(key: string, scope?: "user" | "workspace"): PreferenceEdit;
  /** Check settings-pages and settings.open. A busy settings screen is left intact. */
  open(ws:Workspace, destination:SettingsDestination, options?: {signal?: AbortSignal}):Promise<{status:"opened"}>;
  /** A dedicated host-rendered section for this installation's personal preferences. */
  registerSection(ws:Workspace, section:SettingsSection): Disposable;
  get(key: string, scope?: "user" | "workspace"): Json | undefined;
  set(key: string, value: Json, scope?: "user" | "workspace"): void;
  /**
   * Also called for changes in other windows of this browser or app, and when a
   * workspace of another account opens with another value.
   */
  onDidChange(
    key: string,
    fn: (value: Json | undefined) => void,
    scope?: "user" | "workspace",
  ): Disposable;
}
export interface PluginStorage extends StorageArchives {
  local: LocalStorage;
  /**
   * Small values that stay on this device and belong to one account. On desktop,
   * Android and iOS that is the account of the current workspace's server, and
   * local workspaces share a scope of their own. Opening a workspace of another
   * account switches the scope without a restart: `onDidChange` then reports
   * the keys whose values differ, so do not keep a copy without listening. It
   * also reports what other windows save.
   */
  device: ObservableStorage;
  /**
   * Syncs to every member of the workspace, who can all read it. Never keep a
   * credential here or in "workspace" settings; use PluginContext.secrets.
   *
   * Everyone loads all of it with the workspace. Stay below about 1 MB for the
   * whole plugin, also counting values that were replaced often. Keep data about
   * a note in its records, large data in `blobs`, and what others do not need in
   * `user` or `local`.
   */
  workspace: WorkspaceStorage;
  /**
   * Syncs to the devices of one account and to nobody else, for example reading
   * positions, review history or personal pins. The values belong to the open
   * workspace, so another workspace has its own. They need no write access to
   * it: members who can only read keep theirs as well. Check
   * `ctx.env.supports("user-storage")` on older hosts.
   *
   * Reads and writes throw `unavailable` on a published page and while nobody is
   * signed in to the workspace's server, and `closed` without a workspace.
   * `canWrite` tells before. In a workspace without a server the values belong
   * to the workspace itself, and move to the account that uploads it.
   *
   * On a new device the values arrive after the plugin has started.
   * `onDidChange` reports them, and `whenSynced()` resolves when this device has
   * everything that the server has. Wait for it before you treat a missing
   * value as new, such as when you copy older data here.
   *
   * It is private to the account but not encrypted, so credentials still belong
   * in PluginContext.secrets. The app loads it with the workspace: stay below
   * about 1 MB. A blob key in here does not keep the file, see `blobs.retain`.
   */
  user: UserStorage;
  blobs: Blobs;
}
