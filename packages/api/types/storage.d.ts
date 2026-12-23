import type { Blobs } from "./blobs.js";
import type { Disposable, Json } from "./common.js";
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
/**
 * This plugin's synced data for each block.
 *
 * AFFiNE keeps records with their block. Copies, including "Duplicate", get
 * independent records under the new block ID. Changing a block's type, such as
 * paragraph to list, also gives it a new ID and moves its records there in the
 * same Undo step. When blocks merge, for example into one code block or when
 * Backspace joins two lines, the result keeps this plugin's records from the
 * first block that has any. Clearing a block and then removing it deletes its
 * records. Restoring a version from Page History restores the
 * records of that version.
 */
export interface DocRecords {
  /** Independent keys even for concurrent first writes. */
  records(
    id: string,
  ): StorageMap & { keys(): string[]; entries(): Record<string, Json> };
  /** A reset invalidates all keys, for example after restoring a snapshot. */
  watchRecords(
    id: string,
    callback: (event: {
      keys: string[];
      local: boolean;
      reset: boolean;
    }) => void,
  ): Disposable;
}
export interface Settings {
  get(key: string, scope?: "user" | "workspace"): Json | undefined;
  set(key: string, value: Json, scope?: "user" | "workspace"): void;
  onDidChange(
    key: string,
    fn: (value: Json | undefined) => void,
    scope?: "user" | "workspace",
  ): Disposable;
}
export interface PluginStorage {
  local: LocalStorage;
  device: ObservableStorage;
  workspace: ObservableStorage;
  blobs: Blobs;
}
