import type { Disposable, Workspace } from "./common.js";

/** Only immediate files, never a path or a raw device handle. */
export type DirectoryFile = {
  name: string;
  size: number;
  lastModified: number;
};
export type DirectorySelection = { id: string; name: string };
export type DirectoryChange = "changed" | "permission_denied" | "closed" | "unavailable";

/** Read-only, on devices with persistent directory handles.
 * Requires files.directory. Unsupported devices reject with unavailable. */
export interface DirectoryAccess {
  /** Call from a user gesture. Cancellation returns null and preserves the
   * previous selection. Approval remembers one folder for this workspace. */
  request(
    ws: Workspace,
    options?: { signal?: AbortSignal },
  ): Promise<DirectorySelection | null>;
  current(
    ws: Workspace,
    options?: { signal?: AbortSignal },
  ): Promise<(DirectorySelection & { permission: "granted" }) | { id: string; permission: "prompt" | "denied" } | null>;
  /** A cursor is single use and expires after 60 seconds. A page may be empty
   * if only directories were encountered. Continue while next is present. */
  list(
    ws: Workspace,
    id: string,
    options?: { limit?: number; cursor?: string; signal?: AbortSignal },
  ): Promise<{ items: DirectoryFile[]; next?: string }>;
  /** Detached file, at most 32 MiB. Relist on stale or not_found. */
  read(
    ws: Workspace,
    id: string,
    expected: DirectoryFile,
    options?: { signal?: AbortSignal },
  ): Promise<File>;
  /** One watcher per selected folder. Reread to discover any changes. */
  onDidChange(
    ws: Workspace,
    id: string,
    listener: (event: DirectoryChange) => void,
    options?: { signal?: AbortSignal },
  ): Promise<Disposable>;
  /** Forget this registration, without deleting anything in the folder. */
  forget(ws: Workspace, id: string): Promise<void>;
}
