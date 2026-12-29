import type { Disposable, Workspace } from "./common.js";

export interface OutlineRef {
  /** Heading block ID, scoped to this note. */
  id: string;
  /** Read the outline again after a note edit or access change. */
  version: string;
}
export interface OutlineHeading extends OutlineRef {
  docId: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  /** Zero for top-level headings. Skipped levels do not create parents. */
  depth: number;
  parentId: string | null;
  /** The saved fold on this heading. */
  collapsed: boolean;
  /** An enclosing section or list is folded in the shared note. */
  hidden: boolean;
  /** Plain text, at most 1,024 UTF-16 units. */
  text: string;
  truncated: boolean;
}
export interface OutlinePage {
  items: OutlineHeading[];
  nextAfter?: OutlineRef;
}
export type OutlineState =
  | { status: "ready"; heading: OutlineHeading | null }
  | { status: "inactive" | "permission_denied" | "offline" | "unavailable" };

/** Check env.supports("document-outline") and notes.read. */
export interface DocumentOutline {
  /** The page outline in document order, 1 to 100 headings at a time (default 50). */
  page(
    ws: Workspace, id: string,
    options?: { after?: OutlineRef; limit?: number; signal?: AbortSignal },
  ): Promise<OutlinePage>;
  /** Nonempty heading at the center of the active page, or null before the first.
   * Inactive notes and whiteboard mode report unavailable. */
  current(ws: Workspace, id: string, options?: { signal?: AbortSignal }): Promise<OutlineHeading | null>;
  /** A first result and subsequent changes. Ends when disposed or access ends. */
  watchCurrent(
    ws: Workspace, id: string, listener: (state: OutlineState) => void,
    options?: { signal?: AbortSignal },
  ): Disposable;
  /** Open the note in page mode and reveal that heading. Folds open only in this view. */
  reveal(ws: Workspace, id: string, heading: OutlineRef, options?: { signal?: AbortSignal }): Promise<void>;
}
