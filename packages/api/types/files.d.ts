import type { ClipboardTransfer } from "./clipboard-transfer.js";
import type { Disposable } from "./common.js";

export interface ClipboardContent {
  text?: string;
  /** Comes from any app or website. Sanitize it before you show it. */
  html?: string;
  /** One file for each picture, as PNG where the clipboard offers it. */
  images: Blob[];
}
/**
 * The system clipboard. Call readText, writeText, read and write during
 * a user gesture, before any `await`. The two reviewed copy methods inherited
 * from ClipboardTransfer use the host's approval dialog.
 * Declining the host dialog returns "cancelled". Browser refusal rejects
 * with `permission_denied`. A missing platform feature gives `unavailable`.
 * The Android app can refuse every read.
 *
 * `ctx.env.supports("files")` covers `read` and `write`.
 */
export interface ClipboardAccess extends ClipboardTransfer {
  readText(): Promise<string>;
  writeText(text: string): Promise<void>;
  /**
   * Everything on the clipboard that is text, HTML or a picture. Contains only
   * text in browsers that cannot read more.
   */
  read(): Promise<ClipboardContent>;
  /**
   * Replace the clipboard with one item in up to three forms. The app that
   * pastes chooses one, so add `text` to `html` for plain text fields.
   * Pictures in other formats, also SVG, are converted to PNG. An SVG without a
   * fixed size gets the size of its `viewBox`, up to 4096 pixels a side. Rejects
   * with `invalid` if the browser cannot decode the picture or nothing is given,
   * and with `stale` if the picture is a file that changed on disk after the
   * user chose it. Safari can accept a damaged picture and copy the part it can
   * read. Browsers can remove scripts and other unsafe parts from HTML.
   *
   * If a plugin copies something else before this has finished, the newer
   * content wins and this rejects with an `AbortError`.
   */
  write(content: { text?: string; html?: string; image?: Blob }): Promise<void>;
}
/** A file on this device that the user chose for writing. */
export interface WritableFile extends Disposable {
  /** The name the user chose. */
  readonly name: string;
  /**
   * Replace the whole content. Resolves when the new content is in place.
   * Until then, and if the write fails or is cancelled, the file keeps what it
   * had before this call. For the first write that can be nothing, see
   * `openForWrite`. Writes run one after another, in the order of the calls.
   *
   * Rejects with `permission_denied` if access was withdrawn, `not_found` if
   * the folder is gone, `busy` if another program locks the file, `quota` if
   * the disk is full, and `closed` after `dispose`. Rejects with `stale` if
   * `data` is a file that changed on disk after the user chose it: let them
   * choose it again. The browser can create a target again that the user
   * deleted, so a successful write does not prove that it was still there.
   */
  write(data: Blob, options?: { signal?: AbortSignal }): Promise<void>;
  /** Give up access and cancel unfinished writes. The file stays. */
  dispose(): void;
}
/**
 * Files on this device. Call every method during a user gesture, before any
 * `await`.
 *
 * A dialog waits for a person. Do not end it with `AbortSignal.timeout`: the
 * file can be stored although the call then rejects. Pass a signal that aborts
 * when the user goes elsewhere, such as that of a panel.
 *
 * `ctx.env.supports("files")` covers the result and options of `save`, and
 * `openForWrite` and `pickDirectory`. For pasted or dropped files, this is not
 * the right place: they belong to the editor.
 */
export interface Files {
  /** Cancellation returns an empty list. */
  pick(options?: {
    accept?: string[];
    multiple?: boolean;
    signal?: AbortSignal;
  }): Promise<File[]>;
  /**
   * Let the user choose a folder, and return the files in it and in its
   * subfolders. `path` starts with the name of the folder and uses `/`, like
   * `notes/2026/plan.md`. Empty folders are left out. Cancellation returns an
   * empty list. Some browsers on phones let people choose only single files;
   * `path` is then the file name.
   *
   * `unsupported` in the Android and iOS apps: use `pick` with `multiple`.
   */
  pickDirectory(options?: {
    signal?: AbortSignal;
  }): Promise<{ path: string; file: File }[] | "unsupported">;
  /**
   * Save a copy outside AFFiNE.
   *
   * - `saved`: the Android app wrote the file, or the user completed **Save to
   *   Files** in the share sheet of the iOS app.
   * - `cancelled`: the user closed that dialog. There is no copy.
   * - `started`: the browser or desktop app took over the download, or the
   *   user of the iOS app chose something else, such as Copy, Mail or AirDrop.
   *   Nobody can tell whether a file was stored, so do not delete the original.
   *
   * Rejects with `unavailable` if the app cannot write the file, and in the
   * mobile apps with `stale` if `data` is a file that changed after the user
   * chose it.
   */
  save(
    name: string,
    data: Blob,
    options?: {
      /** Rejects at once. A system dialog that is already open stays open, and
       * the user can still save the file there. */
      signal?: AbortSignal;
      /** Progress from 0 to 1 while the Android or iOS app prepares the file,
       * before its dialog opens. Browsers show the progress of a download
       * themselves and never call this. */
      onProgress?: (done: number) => void;
    },
  ): Promise<"saved" | "cancelled" | "started">;
  /**
   * Let the user choose a file that the plugin can write several times, for
   * example for backups. `name` is only a suggestion. If the user picks an
   * existing file, the browser asks before it replaces it and can empty it
   * at once. If the first write then fails, the old content is lost, so tell
   * the user to choose a new file for a new backup. Access ends with `dispose`,
   * with the plugin and with the page.
   *
   * `unsupported` in Firefox, Safari and the Android and iOS apps: use `save`.
   */
  openForWrite(
    name: string,
    options?: { signal?: AbortSignal },
  ): Promise<WritableFile | "cancelled" | "unsupported">;
  share(
    name: string,
    data: Blob,
  ): Promise<"shared" | "cancelled" | "unsupported">;
}
