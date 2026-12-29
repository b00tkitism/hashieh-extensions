import type { Workspace } from "./common.js";

/** A flattened position among the currently visible groups. The same row can
 * occur more than once when grouped by a multi-select column. */
export interface DatabaseVisibleRow {
  rowId: string;
  index: number;
  groupIndex: number | null;
  selected: boolean;
}

export interface DatabaseViewState {
  blockId: string;
  viewId: string;
  type: "table" | "kanban";
  /** Bound to the current editor, view, ordering, selection and read grants. */
  version: string;
  /** True also when native mobile editing is disabled. */
  readOnly: boolean;
  columnIds: string[];
  /** Number of visible row occurrences after native sorting, search, filters
   * and grouping. Includes those outside the viewport. */
  count: number;
  /** Visible group headers, including collapsed and empty groups. Unsupported
   * column keys and unsupported collapse states are null. */
  groups: { index: number; key: string | null; collapsed: boolean | null }[];
  selection: "none" | "area" | "row" | "cell" | "card" | "group";
  focus: {
    rowId: string;
    columnId: string;
    index: number;
    groupIndex: number | null;
    editing: boolean;
  } | null;
  rows: DatabaseVisibleRow[];
  cursor?: string;
}

export interface DatabaseRowTarget {
  blockId: string;
  viewId: string;
  version: string;
  rowId: string;
  /** Copy this zero-based position from the displayed row. */
  index: number;
}

export interface DatabaseCellTarget extends DatabaseRowTarget {
  columnId: string;
  /** Select the native cell without entering edit mode. Defaults to false. */
  focus?: boolean;
}

interface Options {
  signal?: AbortSignal;
}

/** Requires notes.read, editor.observe and the active page's native renderer.
 * Feature database-interaction. No operation changes the document. */
export interface DatabaseInteraction {
  state(
    ws: Workspace,
    docId: string,
    blockId: string,
    options?: Options & { limit?: number; cursor?: string },
  ): Promise<DatabaseViewState>;
  /** Feature database-grouping. Changes the current user's native table UI. */
  setGroupCollapsed(
    ws: Workspace,
    docId: string,
    target: {
      blockId: string;
      viewId: string;
      version: string;
      groupIndex: number;
      collapsed: boolean;
    },
    options?: Options,
  ): Promise<{ collapsed: boolean }>;
  /** Open the native detail panel. Unavailable on read-only views or linked
   * titles. Requires current document update rights. */
  openRow(
    ws: Workspace,
    docId: string,
    target: DatabaseRowTarget,
    options?: Options,
  ): Promise<{ status: "opened" }>;
  /** Scroll to a rendered cell. The optional native selection is unavailable
   * in a read-only view. */
  revealCell(
    ws: Workspace,
    docId: string,
    target: DatabaseCellTarget,
    options?: Options,
  ): Promise<{ status: "revealed"; focused: boolean }>;
}

export {};
