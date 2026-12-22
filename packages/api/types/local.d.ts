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
  /** Device-local, scoped to this plugin, account and workspace. */
  open(
    name: string,
    options?: {
      version?: number;
      /** Prior versions per key, 0 to 20. Deleting a key also removes its history. */
      history?: number;
      /** Synchronous, atomic upgrade. Prior-format history is discarded on success. */
      migrate?: (
        key: string,
        value: LocalValue,
        previousVersion: number,
      ) => LocalValue;
    },
  ): Promise<LocalCollection>;
}
