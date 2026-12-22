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
/** This plugin's synced data for each block. */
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
