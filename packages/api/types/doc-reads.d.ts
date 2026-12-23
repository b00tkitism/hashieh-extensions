import type { Block } from "./blocks.js";
import type { Workspace } from "./common.js";
import type { DocHandle } from "./docs.js";

export interface ReadOptions {
  /** Add the formatting of texts, see `Block.textRuns`. */
  textRuns?: boolean;
  /** Add this plugin's records and shared texts, see `Block.records`. */
  records?: boolean;
  /**
   * Only blocks of these types, such as "affine:list" or your own. Leaves out
   * the others before it copies them, which saves time in large notes.
   */
  flavours?: string[];
  signal?: AbortSignal;
}
export interface ScanOptions extends ReadOptions {
  /** The default is all notes outside Trash. */
  ids?: string[];
  /** How many notes to read at once, from 1 to 8. The default is 4. */
  concurrency?: number;
  /**
   * Versions from earlier results, by note. Notes that still have that version
   * are neither read nor reported. All others are, also the ones that are
   * missing here.
   */
  since?: Record<string, string>;
}
export type ScanResult =
  | {
      id: string;
      status: "ready";
      blocks: Block[];
      /** Pass it as `since` next time. Empty while a change is being stored,
       * and then the next scan reads the note again. */
      version: string;
    }
  /**
   * - `missing`: the content is not on this device, or not complete. This says
   *   nothing about what the note contains, so never treat it as deleted.
   * - `changed`: the note changed during the read. Read it again.
   * - `denied`: the server refused this note to the account. Its data can still
   *   be on the device, so do not treat it as deleted.
   */
  | { id: string; status: "missing" | "changed" | "denied" }
  | { id: string; status: "error"; message: string };

/**
 * The options `records`, `flavours`, `since` and `requireContent`, the method
 * `versions`, and the fields `version`, `custom` and `ready` are available with
 * `env.supports("doc-reads")`.
 */
export interface DocReads {
  /**
   * Read many notes, one small batch at a time, without opening them. Results
   * come in no promised order.
   *
   * To keep an index between starts, save what you compute together with each
   * `version`, for example in `storage.local`:
   *
   * ```ts
   * ctx.docs.onDidChange(ws, ({ docId }) => queue(docId));
   * for await (const note of ctx.docs.scan(ws, { since: index.versions })) {
   *   if (note.status === "ready") index.put(note.id, note.blocks, note.version);
   * }
   * index.keepOnly(ctx.docs.list(ws));
   * ```
   *
   * Subscribe first, so that no change falls between. Save your own format
   * version too, and start over when it differs.
   */
  scan(ws: Workspace, options?: ScanOptions): AsyncIterable<ScanResult>;
  /**
   * The version of every note that this device has content of, without reading
   * one. Leaves out notes in Trash, refused ones, and ones with a change that is
   * not stored yet. A version changes with every edit of the content or records,
   * whoever made it, and can change without one. Only compare it for equality.
   *
   * Versions belong to this device: keep them in `storage.local`, never in
   * synced data. To combine them with `readBlocks`, take the version before you
   * read.
   */
  versions(
    ws: Workspace,
    options?: { signal?: AbortSignal },
  ): Promise<Record<string, string>>;
  /** Detached, local snapshots without opening a closed document. Content that
   * is missing or incomplete on this device returns undefined, whether the note
   * is open or not. An empty list means that the note has none of these blocks.
   * Empty Change lists invalidate all snapshots for that document. Rejects with
   * `permission_denied` for a note that the server refused to this account. */
  readBlocks(
    ws: Workspace,
    id: string,
    ids?: string[],
    options?: ReadOptions,
  ): Promise<Block[] | undefined>;
  /**
   * Open a note for reading and, with `workspace.write`, for editing. Waits
   * until the app has read what this device stores of it. The right to write is
   * awaited for at most 5 seconds. After that the handle is read-only until
   * `onDidChangeWritable` reports otherwise.
   *
   * On a new device or a slow connection there can be nothing yet. The handle
   * then has no blocks, and `ready` is false. With `requireContent`, this waits
   * up to 5 seconds for the content and then rejects with `not_downloaded`.
   */
  get(
    ws: Workspace,
    id: string,
    options?: { signal?: AbortSignal; requireContent?: boolean },
  ): Promise<DocHandle>;
}
/** Part of DocHandle. */
export interface DocContent {
  /**
   * Whether this device has the content of the note. While it is false, the
   * blocks that you miss are not deleted, only not here yet. `onDidChange` fires
   * when content arrives. An older state counts as ready: others can have
   * changed the note since, see `watchSync`.
   */
  readonly ready: boolean;
}
