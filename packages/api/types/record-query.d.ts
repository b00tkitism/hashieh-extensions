import type { RecordData } from "./structured-records.js";

export type RecordFilter =
  | { field: string; op: "empty" }
  | { field: string; op: "contains"; value: string }
  | { field: string; op: "eq" | "lt" | "lte" | "gt" | "gte"; value: string | number | boolean };

/** For edges and references, type is the destination of this traversal.
 * Reversing the path changes which type belongs there. */
export type RecordPath =
  | { kind: "reference"; field: string; direction: "forward" | "reverse"; type: string }
  | { kind: "edge"; owner: string; key: string; direction: "forward" | "reverse"; type: string }
  | { kind: "hierarchy"; direction: "ancestors" | "descendants"; depth: number };

export type RecordExpression =
  | RecordFilter
  | { op: "id"; value: string }
  | { op: "and" | "or"; terms: readonly RecordExpression[] }
  | { op: "not"; term: RecordExpression }
  | { op: "exists"; path: RecordPath; where?: RecordExpression };

export type RecordInterval = "day" | "week" | "month" | "quarter" | "year";
export type RecordDimension =
  | { field: string; bucket?: RecordInterval }
  | { clock: "createdAt" | "updatedAt"; bucket: RecordInterval; zone?: string };

export interface RecordQuery {
  /** AND with the existing search and filters. Missing values match only empty. */
  where?: RecordExpression;
  /** One to three dimensions. Mutually exclusive with groupBy. */
  grouping?: readonly RecordDimension[];
  /** Continue the group results independently of the records. */
  groupFirst?: number;
  groupAfter?: string;
  /** 1–50. The default is 25. Pages can end early at the byte limit. */
  first?: number;
  after?: string;
  /** Require the same visible result set, or reject with stale. */
  snapshot?: string;
  filters?: readonly RecordFilter[];
  search?: { fields: readonly string[]; text: string };
  sort?: { by: string; dir: "asc" | "desc" };
  /** A single choice, reference or boolean field. Missing values share a null group. */
  groupBy?: string;
  /** A number or duration. Missing values do not enter the average. */
  measure?: string;
}
export interface RecordSnapshotRequest {
  /** Inclusive UTC epoch milliseconds, within retained coverage. */
  at: number;
  /** A point query. Existence paths require a live relationship index. */
  query?: RecordQuery;
  /** Up to 12 increasing checkpoints at or before at. */
  series?: readonly number[];
}
export interface RecordSample {
  at: number;
  total: number;
  measures?: RecordMeasures;
}
export type RecordSnapshot =
  | { status: "gap"; reason: "expired" | "missing" | "schema" }
  | { status: "snapshot"; at: number; page: RecordPage; series: RecordSample[] };

export interface RecordMeasures {
  present: number;
  missing: number;
  sum: number;
  average: number | null;
}
export interface RecordGroup {
  key: string | boolean | null;
  count: number;
  measures?: RecordMeasures;
}
export interface RecordBucket {
  /** Ordered outermost first. Every missing dimension is represented by null. */
  path: (string | boolean | number | null)[];
  /** Total records in each enclosing prefix across all group pages. */
  parents: number[];
  count: number;
  measures?: RecordMeasures;
}

export interface RecordGroupPage {
  /** Number of distinct group paths across the entire visible result. */
  total: number;
  items: RecordBucket[];
  next?: string;
}

export interface RecordPage {
  buckets?: RecordGroupPage;
  items: RecordData[];
  total: number;
  next?: string;
  snapshot: string;
  measures?: RecordMeasures;
  groups?: RecordGroup[];
}
