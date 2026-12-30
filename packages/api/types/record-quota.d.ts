/** Shared workspace allocations may lower the operator ceilings. */
export interface RecordQuota {
  rows?: number;
  rowBytes?: number;
  files?: number;
  fileBytes?: number;
  pageSize?: number;
  schedules?: number;
  jobsPerDay?: number;
  attemptsPerDay?: number;
  queriesPerDay?: number;
}

export type EffectiveQuota = Required<Omit<RecordQuota, "attemptsPerDay" | "queriesPerDay">> & {
  /** No additional daily cap by default. Per-job retry bounds always apply. */
  attemptsPerDay: number | null;
  queriesPerDay: number | null;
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
  };
  /** Next UTC midnight in epoch milliseconds. */
  resetsAt: number;
}
