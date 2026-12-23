import type { Workspace } from "./common.js";

/**
 * - "markdown": with GitHub's tables, task lists and strikethrough, and math.
 * - "html": a page with styles.
 * - "snapshot": JSON with everything in the note, including its canvas, and the
 *   data and shared texts that plugins keep for its blocks.
 */
export type DocFormat = "markdown" | "html" | "snapshot";
/** A file that a text refers to, such as "assets/plan.png". */
export interface DocAsset {
  path: string;
  blob: Blob;
}
export interface DocExport {
  data: Blob;
  /** Names in `data` are these paths. */
  assets: DocAsset[];
  /** What the format cannot hold or this device does not have, in English. */
  warnings: string[];
}
export interface DocImport {
  docId: string;
  /** The new blocks directly at the place, in order. */
  blockIds: string[];
  /** What was left out or is not in the note, in English. */
  warnings: string[];
}
export interface ExportOptions {
  format: DocFormat;
  /** Only these blocks, with those below them and without the title. They come
   * in the order of the note. */
  blockIds?: string[];
  signal?: AbortSignal;
}
export interface ImportOptions {
  format: DocFormat;
  /**
   * Put the content into this note, at the end of `parent` or before one of its
   * blocks, as one Undo step. `parent` is a block that can hold others, usually
   * the "affine:note". Without this there is a new note, for which the account
   * needs the right to create one.
   *
   * What a snapshot has on its canvas is left out here, with a warning. A block
   * that shows a part of a canvas names the original, which AFFiNE looks up in
   * this note and in others of the workspace.
   */
  into?: { doc: string; parent: string; before?: string };
  /** The title of a new note. By default that of the front matter, of the HTML
   * page or of the exported note, or else none. */
  title?: string;
  /** Files for relative links to pictures, and for a snapshot. */
  assets?: DocAsset[];
  /** Until something is written. After that it only stops waiting. */
  signal?: AbortSignal;
}
/**
 * AFFiNE's own converters, which load with the first call. Available with
 * `env.supports("convert")`.
 */
export interface DocConversion {
  /** Reads the note without opening it. It must be on this device, or this
   * throws "not_downloaded". */
  export(
    ws: Workspace,
    id: string,
    options: ExportOptions,
  ): Promise<DocExport>;
  /**
   * Needs `workspace.write`. Everything is converted before the note changes,
   * so there is all of it or nothing. At most, files that no note shows stay in
   * the workspace, and AFFiNE offers to remove those. Resolves when this device
   * has stored the note. Pictures with a web address are downloaded through
   * AFFiNE's image proxy, as when the user pastes them, so do not import text
   * whose addresses must not be visited. Blocks get new IDs. Other plugins hear
   * of blocks from a snapshot as a transfer with the reason "import".
   *
   * To turn an answer into a note, or put it into one:
   *
   * ```ts
   * const { docId } = await ctx.docs.import(ws, answer, {
   *   format: "markdown",
   *   title: "Answer",
   * });
   * ```
   */
  import(
    ws: Workspace,
    data: string | Blob,
    options: ImportOptions,
  ): Promise<DocImport>;
}
