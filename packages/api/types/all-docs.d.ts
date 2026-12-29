import type { Disposable, Workspace } from "./common.js";

export interface AllDocsColumn {
  id: string;
  title: string;
  type: "text" | "number";
  /** Offer both directions inside each native group. */
  sortable?: boolean;
}

export interface AllDocsFilter {
  id: string;
  title: string;
}

export interface AllDocsBadge {
  id: string;
  label: string;
  tone?: "neutral" | "positive" | "warning" | "critical";
}

export interface AllDocsAction {
  id: string;
  title: string;
  /** Require workspace.write and current edit permission on all targets. */
  write?: boolean;
}

export interface AllDocsRow {
  docId: string;
  /** Custom scalar values keyed by column ID. Omitted values sort last. */
  values?: Readonly<Record<string, string | number>>;
  /** IDs of the filters this note matches. */
  filterIds?: readonly string[];
  /** Display up to two badges, in this order. */
  badgeIds?: readonly string[];
}

export interface AllDocsTarget {
  workspaceId: string;
  /** The note whose row menu the user opened. */
  docId: string;
  /** Native selection, independent of the chosen row. */
  selectedDocIds: readonly string[];
}

export interface AllDocsProvider {
  id: string;
  title: string;
  columns?: readonly AllDocsColumn[];
  filters?: readonly AllDocsFilter[];
  badges?: readonly AllDocsBadge[];
  actions?: readonly AllDocsAction[];
  /** Required when actions are present. */
  run?(
    target: AllDocsTarget,
    actionId: string,
    signal: AbortSignal,
  ): void | Promise<void>;
}

export interface AllDocsRegistration extends Disposable {
  /** Replace the named rows and optionally remove other IDs atomically.
   * Each call accepts a combined total of 100 distinct note IDs. */
  update(rows: readonly AllDocsRow[], removeIds?: readonly string[]): void;
}

/** Feature all-docs. Requires notes.read in the open workspace. */
export interface AllDocs {
  register(ws: Workspace, provider: AllDocsProvider): AllDocsRegistration;
}
