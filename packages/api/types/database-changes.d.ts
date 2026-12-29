import type { ChangeSource } from "./changes.js";
import type { Disposable } from "./common.js";

/** IDs in the database itself. The order flag includes additions and removals. */
export interface DatabaseChangeSet {
  added: string[];
  changed: string[];
  removed: string[];
  order: boolean;
}

export type DatabaseViewSetting =
  | "name"
  | "type"
  | "filter"
  | "sort"
  | "grouping"
  | "layout"
  | "other";

/** Invalidate cached reads after a transaction. No cell values are included. */
export interface DatabaseChange {
  docId: string;
  databaseId: string;
  source: ChangeSource;
  origin?: string;
  self: boolean;
  /** A non-null reason ends this subscription. Discard cached state. */
  reload: "removed" | "replaced" | "unknown" | "limit" | null;
  title: boolean;
  schema: boolean;
  /** Changed rows include direct cell edits and row metadata changes. */
  rows: DatabaseChangeSet;
  /** Definition changes. Refresh values in each changed column. */
  columns: DatabaseChangeSet;
  views: DatabaseChangeSet;
  /** Directly edited cells. Changes to whole rows or columns need no cell list. */
  cells: { rowId: string; columnId: string }[];
  viewSettings: { viewId: string; settings: DatabaseViewSetting[] }[];
}

export interface DatabaseChanges {
  /** Requires database-changes and notes.read on a live document handle.
   * Subscribe outside a transaction, before the first read.
   * Keep the handle open while listening. */
  onDidChangeDetails(callback: (event: DatabaseChange) => void): Disposable;
}
