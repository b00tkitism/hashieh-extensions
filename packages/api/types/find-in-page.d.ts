import type { Workspace } from "./common.js";

export interface PageRange {
  blockId: string;
  /** UTF-16 offset in the original block. */
  start: number;
  /** Exact text in the note, including capitalization. */
  expected: string;
}
export interface PageMatchRef {
  /** Opaque search version for this editor and read grant. */
  version: string;
  /** Zero-based occurrence in page order. */
  index: number;
}
export interface PageMatch extends PageRange, PageMatchRef {
  docId: string;
  total: number;
}

export interface PageFindOptions {
  signal?: AbortSignal;
}

/** Requires env.supports("find-in-page") and notes.read. The target must
 * be the active note in page mode. Works locally and in connected workspaces. */
export interface PageFind {
  /** Find a literal and select its first occurrence. Null means no match. */
  start(
    ws: Workspace, id: string, query: string,
    options?: PageFindOptions & { matchCase?: boolean },
  ): Promise<PageMatch | null>;
  /** Wrap at the last match. Start again after changing the page or query. */
  next(
    ws: Workspace, id: string, from: PageMatchRef, options?: PageFindOptions,
  ): Promise<PageMatch>;
  /** Wrap at the first match. */
  previous(
    ws: Workspace, id: string, from: PageMatchRef, options?: PageFindOptions,
  ): Promise<PageMatch>;
  /** Select a known range after comparing its exact text. */
  highlight(
    ws: Workspace, id: string, range: PageRange, options?: PageFindOptions,
  ): Promise<void>;
  /** Also requires workspace.write and user confirmation for this match.
   * Empty text removes it. Saved means stored on this device. */
  requestReplace(
    ws: Workspace, id: string, match: PageMatchRef, replacement: string,
    options?: PageFindOptions,
  ): Promise<"saved" | "cancelled">;
  /** Hand a query to the desktop window's native find bar. Its results
   * belong to the user. Other platforms reject with unavailable. */
  showNative(
    ws: Workspace, id: string, query: string, options?: PageFindOptions,
  ): Promise<void>;
}
