import type { Disposable } from "./common.js";
import type { PluginError } from "./errors.js";

/**
 * How far this plugin's own changes have come since `watchDelivery` was called:
 * saved on this device first, then accepted by the server. Nothing here says
 * that another device has received or shown them.
 *
 * In a workspace without a server, saving on this device completes delivery.
 */
export interface Delivery {
  /**
   * - `idle`: everything counted here has been delivered.
   * - `saving`: something is not saved on this device yet.
   * - `syncing`: saved on this device, and on its way to the server.
   * - `offline`: the server cannot be reached. Delivery continues by itself.
   * - `failed`: this device or the server refused something. The changes are
   *   kept and tried again, but may need the user: offer a copy or an export.
   */
  status: "idle" | "saving" | "syncing" | "offline" | "failed";
  /** Changes that the server does not have yet. */
  pending: number;
  /** Changes that this device has saved, including the completed ones. */
  savedLocally: number;
  /** Changes that the server has accepted. */
  completed: number;
  /** From the first change of the last batch until this device had saved it. */
  lastLocalMs: number | null;
  /** From the first change of the last batch until the server had accepted it,
   * including retries. */
  lastBatchMs: number | null;
  /**
   * Why pending changes do not get on, or null. It clears when they do.
   * Useful codes: `offline`, `quota` for a full disk on this device,
   * `permission_denied` when the server refuses the edit, no longer has the
   * note or ended access to it, `limit` for a note that is too large, and
   * `unavailable` for anything else.
   */
  error: PluginError | null;
}
export interface SyncedOptions {
  /** `"local"` is saved on this device, `"server"`, the default, also accepted
   * by the server. Neither says that another device has shown the change. */
  stage?: "local" | "server";
  signal?: AbortSignal;
}
/** The state of a whole note, whoever changed it. */
export interface DocumentSync {
  ready: boolean;
  loaded: boolean;
  /** Something is being saved on this device, or waits for that. */
  updating: boolean;
  /** Nothing is left to send or receive. Also true if `removed` is. */
  synced: boolean;
  syncing: boolean;
  syncRetrying: boolean;
  syncErrorMessage: string | null;
  /** This device cannot load or save the note, and tries again. */
  localErrorMessage: string | null;
  /** The server no longer has the note, or no longer lets this account use it.
   * Changes stay on this device. */
  removed: boolean;
}
/** The delivery of what one plugin wrote in one place. */
export interface WatchesDelivery {
  /**
   * Counts this plugin's changes from now on, and calls back at once with the
   * current state. Undo and Redo count if they touch something that the plugin
   * wrote, even before this call. Changes by others do not count, neither do
   * earlier changes.
   */
  watchDelivery(callback: (state: Delivery) => void): Disposable;
  /**
   * Resolves when everything changed here so far has reached the stage, for
   * example before a dialog closes. Await it after `transact`, not inside.
   *
   * While the server cannot be reached this keeps waiting, so pass a signal to
   * give up. It rejects with the PluginError that `Delivery.error` would show
   * when the status would be `failed`. The changes are still kept then. It
   * rejects with an AbortError when the note or the plugin closes.
   */
  whenSynced(options?: SyncedOptions): Promise<void>;
}
export interface DocDelivery extends WatchesDelivery {
  watchSync(callback: (state: DocumentSync) => void): Disposable;
}
