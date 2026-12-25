import type { Disposable } from "./common.js";

export interface BlobState {
  /**
   * This device has sent the file to the sync server or received it from there.
   * Never true in a local workspace. Stays true if the server deletes the file
   * later because nothing used it: `retry` then sends it again.
   */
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
   *
   * Undo never takes this hold back, also not when it undoes an older step that
   * held the same file: only `release` ends it. If Undo should release the file
   * with your record, store it without `ref` and call `retain` in the same
   * `DocHandle.transact` as the record.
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
  /**
   * Bytes. Undefined only if the file is not on this device and this plugin
   * held it without ever storing or reading it.
   */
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
 * holds it. Without a hold, it is also in use while its key stands in a record,
 * in shared text, in workspace storage, in a property of a plugin's block or in
 * a cell of a database. The key can be part of a longer string, such as a link,
 * if it is a SHA-256 with its `=` at the end, or with `%3D` for it. Files from
 * old versions of AFFiNE can have other keys. These only count if the string is
 * nothing but the key. If an app without plugin support deletes a block, its
 * records and texts remain and keep their files. Files stay when the plugin is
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
   * Make sure that the server has a file, and wait for it. Uploads the file
   * again if the server has deleted it. Rejects like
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
   * with `watch`, or pass `waitForUpload`. Rejects with `stale` if a picked
   * file has changed or gone since.
   *
   * With `ref`, the file stays held for that place even if another device
   * releases it there at the same time.
   */
  put(value: Blob, options?: BlobPutOptions): Promise<string>;
  /**
   * Hold a stored file for one more place.
   *
   * On its own, a repeated call writes nothing, so you can call it whenever a
   * page opens. But a release that another device makes at the same time then
   * wins. When the user adds a file to a block that may already hold it, call
   * this inside `DocHandle.transact` together with the change to your record.
   * The hold then outlives such a release. For `'workspace'`, only `put` does
   * that.
   *
   * If nothing held the file for some time, the server can have deleted it. Call
   * `retry` afterwards to send it again.
   *
   * For a block, first open its document with `docs.get`. Inside
   * `DocHandle.transact` the reference is part of the same Undo step, also when
   * the block already holds the file. Undo takes back only what the step added:
   * holds from before, from `put` and from other devices stay. Once every step
   * that held the file is undone, it is released. On its own, or with
   * `undo: "none"`, it is not an Undo step.
   *
   * References follow a block when it is copied, merged, exported or restored,
   * and stop counting when it is deleted.
   * The clipboard does not carry the file itself: after a paste into another
   * workspace, `get` finds nothing there.
   */
  retain(key: string, ref: BlobRef): void;
  /**
   * End the hold of this plugin on a file for one place, however often `put` and
   * `retain` made it. Undo of an older step does not bring it back. Inside
   * `DocHandle.transact` the release itself is part of the Undo step. Does
   * nothing if the plugin does not hold the file there.
   */
  release(key: string, ref: BlobRef): void;
  /**
   * The files this plugin holds in the workspace. Skips documents that are in
   * the Trash, not readable or not downloaded yet, so a missing file is no
   * proof that nothing holds it.
   */
  list(options?: { signal?: AbortSignal }): Promise<HeldBlob[]>;
}
