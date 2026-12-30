/** Shared workspace allocations may lower the operator ceilings. */
export interface RecordQuota {
  rows?: number;
  rowBytes?: number;
  files?: number;
  fileBytes?: number;
  /** Maximum raw bytes for one new attachment. */
  fileSize?: number;
  pageSize?: number;
  schedules?: number;
  jobsPerDay?: number;
  attemptsPerDay?: number;
  queriesPerDay?: number;
  scopes?: number;
  bindingsPerScope?: number;
  scopeBindings?: number;
  /** Retained record evidence, in whole 24-hour days. Defaults to 30 within operator bounds. */
  historyDays?: number;
}

export type EffectiveQuota = Required<Omit<RecordQuota, "attemptsPerDay" | "queriesPerDay">> & {
  /** No additional daily cap by default. Per-job retry bounds always apply. */
  attemptsPerDay: number | null;
  queriesPerDay: number | null;
  /** Operator-only ceilings shared across all extensions in the workspace. */
  workspaceSchedules: number;
  workspaceJobsPerDay: number;
  /** Operator-only bounds for historyDays. */
  historyMinDays: number;
  historyMaxDays: number;
};

export interface RecordQuotaReport {
  limits: EffectiveQuota;
  /** Present only for administrators who may see all relevant usage. */
  usage?: {
    rows: number;
    rowBytes: number;
    files: number;
    fileBytes: number;
    schedules: number;
    jobsToday: number;
    attemptsToday: number;
    queriesToday: number;
    scopes: number;
    /** Peak number of bindings held in any one scope. */
    bindingsPerScope: number;
    scopeBindings: number;
  };
  /** Requires records.history and unrestricted history access. Estimates cover this type. */
  history?: {
    /** Conservatively known lower bound for as-of queries, in epoch milliseconds. */
    earliestAt: number;
    gaps: { before: number; reason: "expired" | "missing" }[];
    /** Accessible retained events and estimated stored snapshot bytes. */
    events: number;
    bytes: number;
    /** Estimated events and bytes that would age out at each shorter allowed period. */
    shortening: { days: number; events: number; bytes: number }[];
  };
  /** Next UTC midnight in epoch milliseconds. */
  resetsAt: number;
}
