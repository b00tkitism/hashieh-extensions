import type { Disposable } from "./common.js";

/** Local plugin transactions observed since this subscription began. */
export interface Delivery {
  pending: number;
  completed: number;
  /** Oldest write to AFFiNE's persistence and sync barrier, not a peer render. */
  lastBatchMs: number | null;
  error: string | null;
}
export interface DocumentSync {
  ready: boolean;
  loaded: boolean;
  updating: boolean;
  synced: boolean;
  syncing: boolean;
  syncRetrying: boolean;
  syncErrorMessage: string | null;
}
export interface DocDelivery {
  /** Counts nonempty writes, coalesces waits and retries sync failures. */
  watchDelivery(callback: (state: Delivery) => void): Disposable;
  watchSync(callback: (state: DocumentSync) => void): Disposable;
}
