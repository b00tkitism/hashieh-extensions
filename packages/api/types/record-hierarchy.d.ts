import type { Workspace } from "./common.js";
import type { RecordQuery } from "./record-query.js";
import type {
  RecordKey,
  RecordOutcome,
  RecordRef,
} from "./structured-records.js";

export interface RecordPosition {
  /** null places the row at the root of its registered type. */
  parent: string | null;
  /** A finite numeric rank, sorted ascending. Ties use the stable record ID. */
  order: number;
}
export interface RecordHierarchyNode extends RecordPosition, RecordRef {}
export interface RecordHierarchyPage {
  total: number;
  snapshot: string;
  next?: string;
  items: RecordHierarchyNode[];
}
type Options = Pick<RecordQuery, "first" | "snapshot" | "after"> & {
  signal?: AbortSignal;
};
export interface RecordHierarchy {
  children(
    workspace: Workspace,
    type: string,
    options: Options & { parent: string | null },
  ): Promise<RecordHierarchyPage>;
  /** Closest parent first. The starting node itself is omitted. */
  ancestors(
    workspace: Workspace,
    key: RecordKey,
    options?: Options,
  ): Promise<RecordHierarchyPage>;
  /** Update the parent and sibling order in a single conditional write. */
  move(
    workspace: Workspace,
    ref: RecordRef,
    /** Set scope when promoting an inheriting child to a new root. */
    position: RecordPosition & { scope?: string },
    options?: { signal?: AbortSignal },
  ): Promise<RecordOutcome>;
}
