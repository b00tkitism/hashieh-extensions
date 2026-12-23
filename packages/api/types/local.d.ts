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
export interface LocalCollection {
  keys(): Promise<string[]>;
  get(key: string): Promise<LocalSnapshot | undefined>;
  history(key: string): Promise<LocalSnapshot[]>;
  /** All changes commit together. Returns one new revision per put and null per deletion. */
  commit(changes: LocalChange[]): Promise<(string | null)[]>;
}
export interface LocalWriter extends Disposable {
  /** Accepted batches finish in their original scope, including during teardown. */
  commit(changes: LocalChange[]): Promise<void>;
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
 * account of the device.
 */
export interface LocalStorage {
  /** Total origin usage and quota, when reported by the browser. */
  estimate(): Promise<{ usage?: number; quota?: number }>;
  /**
   * Write-only access to a version 1 collection without history. On dispose,
   * workspace close or plugin shutdown, synchronously capture a final batch
   * once. Return undefined when clean. Await commit for acknowledgement;
   * browsers cannot guarantee async writes after process termination.
   */
  writer(name: string, onClose: () => LocalChange[] | undefined): LocalWriter;
  /** Open or create a collection of this workspace and account. */
  open(
    name: string,
    options?: {
      version?: number;
      /** Prior versions per key, 0 to 20. Deleting a key also removes its history. */
      history?: number;
      /**
       * Synchronous, atomic upgrade. Prior-format history is discarded on success.
       *
       * It can also run in a collection that already has this version: on
       * desktop, Android and iOS the user may later assign records from before
       * accounts were separated. They never replace a record of the account.
       * One of these that `migrate` throws for stays hidden, and later opens
       * offer it again. Any other throw fails `open` and changes nothing.
       */
      migrate?: (
        key: string,
        value: LocalValue,
        previousVersion: number,
      ) => LocalValue;
    },
  ): Promise<LocalCollection>;
}
