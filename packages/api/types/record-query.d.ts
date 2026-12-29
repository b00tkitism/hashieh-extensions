import type { RecordData } from "./structured-records.js";

export type RecordFilter =
  | { field: string; op: "empty" }
  | { field: string; op: "contains"; value: string }
  | { field: string; op: "eq" | "lt" | "lte" | "gt" | "gte"; value: string | number | boolean };

export interface RecordQuery {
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
export interface RecordPage {
  items: RecordData[];
  total: number;
  next?: string;
  snapshot: string;
  measures?: RecordMeasures;
  groups?: RecordGroup[];
}
