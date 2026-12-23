import type { Blobs } from "./blobs.js";
import type { ChangeSource } from "./changes.js";
import type { Disposable, Json } from "./common.js";
import type { WatchesDelivery } from "./delivery.js";
import type { LocalStorage } from "./local.js";

export interface StorageMap {
  get(key: string): Json | undefined;
  set(key: string, value: Json): void;
  delete(key: string): void;
}
export interface ObservableStorage extends StorageMap {
  entries(): Record<string, Json>;
  onDidChange(fn: (keys: string[]) => void): Disposable;
}
/** `watchDelivery` starts again from zero when another workspace opens. */
export interface WorkspaceStorage extends ObservableStorage, WatchesDelivery {
  /** `local` is false for a change from another device or member. */
  onDidChange(
    fn: (keys: string[], change: { local: boolean }) => void,
  ): Disposable;
}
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
/**
 * Settings of this plugin. "user" settings, the default, stay on this device
 * and belong to one account, like PluginStorage.device. "workspace" settings
 * sync to everyone in the workspace.
 *
 * What you read always fits the `settings` schema of the manifest: a saved value
 * that it rejects reads as its default, and stays saved until that setting
 * changes. `PluginModule.migrateSettings` can convert values of older versions.
 */
export interface Settings {
  get(key: string, scope?: "user" | "workspace"): Json | undefined;
  set(key: string, value: Json, scope?: "user" | "workspace"): void;
  /** Also called when a workspace of another account opens with another value. */
  onDidChange(
    key: string,
    fn: (value: Json | undefined) => void,
    scope?: "user" | "workspace",
  ): Disposable;
}
export interface PluginStorage {
  local: LocalStorage;
  /**
   * Small values that stay on this device and belong to one account. On desktop,
   * Android and iOS that is the account of the current workspace's server, and
   * local workspaces share a scope of their own. Opening a workspace of another
   * account switches the scope without a restart: `onDidChange` then reports
   * the keys whose values differ, so do not keep a copy without listening.
   */
  device: ObservableStorage;
  /**
   * Syncs to every member of the workspace, who can all read it. Never keep a
   * credential here or in "workspace" settings; use PluginContext.secrets.
   */
  workspace: WorkspaceStorage;
  blobs: Blobs;
}
