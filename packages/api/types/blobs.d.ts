import type { Disposable } from "./common.js";

export interface BlobState {
  /** The sync server has the file. Never true in a local workspace. */
  confirmed?: boolean;
  needUpload: boolean;
  needDownload: boolean;
  downloading: boolean;
  uploading: boolean;
  /** The server does not accept a file of this size. Retrying cannot help. */
  overSize: boolean;
  /** Why the last transfer failed. */
  errorMessage?: string | null;
  /** When the host tries again by itself, in milliseconds since 1970. */
  retryAt?: number;
}

/**
 * What a file belongs to. Use the block that shows it, or `'workspace'` for a
 * file that workspace storage or several documents need.
 */
export type BlobRef = "workspace" | { doc: string; block: string };

export interface BlobPutOptions {
  /**
   * Hold the file for this block or for the workspace. The host opens a closed
   * document to do so. If the reference is refused, nothing is stored. Pass it
   * whenever you can: a file nothing refers to is deleted after a while.
   */
  ref?: BlobRef;
  /**
   * Also wait for the server to have the file. Rejects with `limit` (the file
   * is too large), `quota`, `offline` or `unavailable`, for example in a local
   * workspace. The file and its reference stay on this device in every case,
   * and sync keeps trying: do not store it again, call `retry(key)`.
   */
  waitForUpload?: boolean;
  /**
   * Cancels storing, or only the wait once the file is stored. The upload goes
   * on.
   */
  signal?: AbortSignal;
}

/** A file that this plugin holds. */
export interface HeldBlob {
  key: string;
  /** Bytes. Undefined for a file held with `retain` and not on this device. */
  size?: number;
  /** Undefined in the same case as `size`. */
  mime?: string;
  refs: BlobRef[];
}

/**
 * Synced files. The key is the SHA-256 of the content, so equal files share
 * one key, also with images and with other plugins.
 *
 * AFFiNE deletes files that nothing uses: the server some time after upload,
 * people through the "Unused blobs" setting. A file is in use while a plugin
 * holds it. Without a hold, it is also in use while its key is a whole string
 * in a record, in workspace storage or in a property of a plugin's block, but
 * not while it is only part of a longer string. Files stay when the plugin is
 * off or uninstalled. Servers without BetterAFFiNE plugin support know none of
 * this. They delete plugin files and do not send them to other devices.
 *
 * There is no way to delete a file directly, since others can use the same
 * content. Release it instead.
 */
export interface Blobs {
  /** Follow the transfer of a file, starting with its current state. */
  watch(key: string, callback: (state: BlobState) => void): Disposable;
  /**
   * Upload a file now and wait for the server. Rejects like
   * `BlobPutOptions.waitForUpload`, and with `not_found` if the file is not on
   * this device.
   */
  retry(key: string, options?: { signal?: AbortSignal }): Promise<void>;
  /** Every file on this device, also of AFFiNE and other plugins. */
  listLocal(): Promise<{ key: string; size: number; mime: string }[]>;
  /** Read a file and download it if necessary. */
  get(key: string): Promise<Blob | undefined>;
  /**
   * Store a file and return its key. Resolves when the file is safe on this
   * device; the upload goes on in the background and can still fail. Follow it
   * with `watch`, or pass `waitForUpload`.
   */
  put(value: Blob, options?: BlobPutOptions): Promise<string>;
  /**
   * Hold a stored file for one more place. Holding it twice changes nothing.
   *
   * For a block, first open its document with `docs.get`. Inside
   * `DocHandle.transact` the reference is part of the same Undo step; on its
   * own it is not an Undo step. References follow a block when it is copied,
   * merged, exported or restored, and stop counting when it is deleted.
   * The clipboard does not carry the file itself: after a paste into another
   * workspace, `get` finds nothing there.
   */
  retain(key: string, ref: BlobRef): void;
  /** Give up one hold of this plugin. Unknown holds are ignored. */
  release(key: string, ref: BlobRef): void;
  /**
   * The files this plugin holds in the workspace. Skips documents that are in
   * the Trash, not readable or not downloaded yet, so a missing file is no
   * proof that nothing holds it.
   */
  list(options?: { signal?: AbortSignal }): Promise<HeldBlob[]>;
}
