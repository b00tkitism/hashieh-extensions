import type { Disposable, Json } from "./common.js";

export type LocalValue = Json | ArrayBuffer;
export interface LocalSnapshot {
  revision: string;
  value: LocalValue;
}
export type LocalChange = {
  key: string;
  /** null requires absence, a revision requires a match, omitted means unconditional. */
  expected?: string | null;
} & ({ value: LocalValue } | { delete: true });
export interface LocalEntry extends LocalSnapshot {
  key: string;
}
/** Omit everything to read the whole collection. */
export type LocalQuery =
  | {
      /** These keys, in this order. Keys that do not exist are left out. */
      keys: readonly string[];
    }
  | {
      keys?: undefined;
      prefix?: string;
      /** Continue behind this key, the last one of the previous page. */
      after?: string;
      limit?: number;
    };
/**
 * Methods reject with a PluginError. Its code is "conflict" for another
 * revision than expected, "quota" for a full device, "version" for a
 * collection that another version of the plugin has converted, "closed" for
 * one that was dropped or whose workspace was deleted, and "invalid" for
 * unusable arguments. A closed workspace rejects with an AbortError. On hosts
 * with `ctx.env.supports("local-collections")`, a commit that rejects has saved
 * nothing, whatever the error. That name also covers `entries`, `onDidChange`,
 * `collections`, `drop`, `persist`, `persisted`, writer options and
 * `LocalWriter.close`.
 */
export interface LocalCollection {
  keys(): Promise<string[]>;
  get(key: string): Promise<LocalSnapshot | undefined>;
  /**
   * Read many records at once. They all come from the same moment, and are
   * sorted by key unless you name the keys. Use a prefix and limit when values
   * are large.
   */
  entries(query?: LocalQuery): Promise<LocalEntry[]>;
  /** Prior versions, the newest first. */
  history(key: string): Promise<LocalSnapshot[]>;
  /** All changes commit together. Returns one new revision per put and null per deletion. */
  commit(changes: LocalChange[]): Promise<(string | null)[]>;
  /**
   * Called after keys were saved or deleted by any handle or writer. `local` is
   * false for another window of this browser profile. Events carry no values:
   * read those you need. They end with the workspace or the plugin. They do not
   * arrive while a page is suspended, so read again when it becomes visible.
   */
  onDidChange(
    fn: (event: { keys: string[]; local: boolean }) => void,
  ): Disposable;
}
/** On hosts without "local-collections", commit resolves to undefined. */
export interface LocalWriter extends Disposable {
  /** Accepted batches finish in their original scope, including during teardown. */
  commit(changes: LocalChange[]): Promise<(string | null)[]>;
  /**
   * Save the final batch and wait for all earlier ones. Rejects if something
   * could not be saved. The host then also tells the user, as for dispose().
   */
  close(): Promise<void>;
}
export interface LocalCollectionOptions {
  /** Default: 1. */
  version?: number;
  /**
   * Prior versions per key, 0 to 20. It belongs to the collection: leave it
   * out to keep what the collection has, which is 0 at first. Each version is
   * stored once, so a commit does not write earlier values again, but all of
   * them count towards the quota. Deleting a key also removes its history.
   */
  history?: number;
  /**
   * Synchronous, atomic upgrade. The converted records start without history.
   *
   * The originals stay for 30 days, or until the next migration. If the user
   * rolls the plugin back, the older version finds them again as it left them,
   * and does not see what the newer one wrote. After the next update, records
   * that the older version did not touch are as the newer one left them. Those
   * it changed are converted again and replace the newer ones.
   *
   * It can also run in a collection that already has this version: on
   * desktop, Android and iOS the user may later assign records from before
   * accounts were separated, and a local workspace may become a cloud
   * workspace whose collection has another version. They never replace a record
   * of the account, and a rollback brings their originals back too. One of
   * these that `migrate` throws for stays hidden, and later opens offer it
   * again until the plugin deletes that key. Any other throw fails `open` and
   * changes nothing.
   */
  migrate?: (
    key: string,
    value: LocalValue,
    previousVersion: number,
  ) => LocalValue;
}
/**
 * Collections stay on this device. Each belongs to this plugin, one workspace
 * and the account it was opened with:
 *
 * - On desktop, Android and iOS, the account signed in to the workspace's
 *   server. A local workspace has collections of its own that do not depend on
 *   who is signed in.
 * - On the web, the account of the web app, for every workspace. Visitors who
 *   are not signed in share one scope.
 *
 * Another account on this device cannot see them, and they are there again when
 * the first one returns. The app reloads when the account of an open workspace
 * changes. Uninstalling deletes them, on desktop and mobile apps for every
 * account of the device, and so does deleting the workspace. They move along
 * when a local workspace becomes a cloud workspace.
 */
export interface LocalStorage {
  /** Total origin usage and quota, when reported by the browser. */
  estimate(): Promise<{ usage?: number; quota?: number }>;
  /** Whether the browser promised not to delete local data to free space. */
  persisted(): Promise<boolean>;
  /**
   * Ask the browser to keep local data when the device runs out of space.
   * Resolves to false if it refuses or cannot. It can show a question, so call
   * this when the user keeps something that exists nowhere else.
   */
  persist(): Promise<boolean>;
  /** The collections of this workspace and account. */
  collections(): Promise<{ name: string; version: number }[]>;
  /**
   * Delete a collection with its history. Open handles then reject with
   * "closed", also after it was created again by a later open(). An open writer
   * creates it again with its next batch. Does nothing if there is none.
   */
  drop(name: string): Promise<void>;
  /**
   * Save changes without reading, such as recovery drafts.
   *
   * `capture` returns what is not committed yet, or undefined when clean. It
   * must be synchronous. The host calls it on dispose, close, workspace close
   * and plugin shutdown, and then the writer is closed. It also calls it when
   * the page is hidden, reloads or closes, and then the writer stays open. So
   * return each change once, and treat it as handed over. If the host cannot
   * save it, it tells the user, keeps the changes in memory and offers to try
   * again or save them as a file. If another handle, writer or window has saved
   * one of the keys since, that newer data stays, and only the user can decide
   * about the older changes.
   *
   * After a rejected commit() the plugin still owns the changes. Browsers
   * cannot guarantee writes once the process ends, so await commit for
   * acknowledgement.
   *
   * Pass the options you pass to open(). Without a version, the writer rejects
   * with "version" in a collection of a newer version.
   */
  writer(
    name: string,
    capture: () => LocalChange[] | undefined,
    options?: LocalCollectionOptions,
  ): LocalWriter;
  /** Open or create a collection of this workspace and account. */
  open(
    name: string,
    options?: LocalCollectionOptions,
  ): Promise<LocalCollection>;
}
