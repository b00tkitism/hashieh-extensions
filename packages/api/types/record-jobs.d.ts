import type { Workspace } from "./common.js";
import type { RecordBulkChange } from "./record-bulk.js";
import type {
  RecordCell,
  RecordKey,
  RecordValues,
} from "./structured-records.js";

export type RecordActionMapping = {
  from: number | "event";
  field: string;
  into: string;
};
export type RecordJobCondition =
  | {
      from: number | "event";
      field: string;
      test: "eq" | "ne";
      value: RecordCell | null;
    }
  | {
      from: number | "event";
      field: string;
      test: "lt" | "lte" | "gt" | "gte";
      value: number;
    }
  | { all: readonly RecordJobCondition[] }
  | { any: readonly RecordJobCondition[] }
  | { not: RecordJobCondition };
export type RecordJobTrigger = {
  actions: readonly ("create" | "update" | "delete")[];
  /** A change to an unselected field alone never starts a run. */
  fields: readonly string[];
  record?: string;
  delayMinutes?: number;
  /** Accept only an explicitly linked upstream trigger's committed writes. */
  chainOnly?: true;
  /** Up to four reviewed, chain-only triggers in this type, owned by this account. */
  downstream?: readonly Pick<RecordScheduleRef, "id" | "revision">[];
};
/** Monday is 1. Negative month days and weekday ordinals count from the end. */
export type RecordJobRepeat =
  | "daily"
  | { minutes: number }
  | { days: number }
  | { weekdays: readonly number[] }
  | { months: number; day: number }
  | { months: number; weekday: number; ordinal: number };
export interface RecordJobCalendar {
  startAt: number;
  expiresAt: number;
  timeZone: string;
  repeat?: RecordJobRepeat;
}
export interface RecordJobBatch extends RecordKey {
  startAt: number;
  expiresAt: number;
  attempts: number;
  chunkSize: number;
  changes: readonly RecordBulkChange[];
}
export interface RecordJobProgress {
  completed: number;
  remaining: number;
  total: number;
  chunks: number;
}
export type RecordJobAction =
  | {
      kind: "lookup";
      id: string;
      fields: readonly string[];
      when?: readonly { field: string; equals: RecordCell | null }[];
    }
  | {
      kind: "create";
      values: RecordValues;
      map?: readonly RecordActionMapping[];
    }
  | {
      kind: "update";
      id: string;
      version: string;
      values: Record<string, RecordCell | null>;
      map?: readonly RecordActionMapping[];
    }
  | {
      /** Uses the event's exact record and version. Stale writes fail. */
      kind: "updateEvent";
      values: Record<string, RecordCell | null>;
      map?: readonly RecordActionMapping[];
    }
  | { kind: "notify"; from: number }
  | {
      kind: "request";
      from: number;
      connection: string;
      fields: readonly string[];
    };
export interface RecordScheduleDraft extends RecordJobCalendar {
  version: 1;
  /** A trigger uses committed changes instead of a time recurrence. */
  trigger?: RecordJobTrigger;
  condition?: RecordJobCondition;
  missed: "skip" | "latest";
  attempts: number;
  /** One to eight steps. A source number is a zero-based index into earlier steps. */
  steps: readonly RecordJobAction[];
}
export interface RecordScheduleRef extends RecordKey {
  revision: string;
}
export interface RecordSchedule extends RecordScheduleRef {
  owner: string;
  kind?: "event" | "batch";
  state: "active" | "paused" | "cancelled" | "finished" | "expired" | "revoked";
  createdAt: number;
  nextAt: number | null;
  expiresAt: number;
}
export type RecordJobReason =
  | "not_found"
  | "permission_denied"
  | "conflict"
  | "stale"
  | "version"
  | "invalid"
  | "limit"
  | "unavailable"
  | "abandoned"
  | "missed"
  | "condition"
  | "cancelled"
  | "expired"
  | "disabled";
export type RecordJobAttempt = {
  at: number;
  action:
    | "claim"
    | "retry"
    | "abandoned"
    | "complete"
    | "skip"
    | "fail"
    | "cancel"
    | "expire"
    | "revoke"
    | "replay"
    | "chunk";
  attempt: number;
  reason?: RecordJobReason;
};
export type RecordJobRun = {
  id: string;
  at: number;
  state:
    | "waiting"
    | "running"
    | "completed"
    | "skipped"
    | "failed"
    | "expired"
    | "cancelled"
    | "revoked";
  attempts: number;
  limit: number;
  availableAt: number | null;
  reason?: RecordJobReason;
  operationId?: string;
  progress?: RecordJobProgress;
  /** The execution token groups authorized runs without exposing source rows or rule data. */
  chain?: {
    execution: string;
    depth: number;
    /** A stop may affect only one of several outgoing branches. */
    stop?: "loop" | "depth" | "fanout" | "actions" | "deadline" | "quota" | "changed" | "permission_denied" | "cancelled";
  };
  history: RecordJobAttempt[];
};
/** Visible retained runs of this schedule, independent of the requested page. */
export interface RecordJobSummary {
  waiting: number;
  running: number;
  /** A subset of waiting, following a transient failure. */
  retrying: number;
  failed: number;
  /** Server-side age since availability. Zero if no live job is due. */
  oldestReadyMs: number;
}
export interface RecordJobPage {
  first?: number;
  after?: string;
  signal?: AbortSignal;
}
export type RecordScheduleResult = RecordSchedule | "cancelled";
export interface RecordJobs {
  /** UTC instants from the server's own scheduler. after is exclusive. */
  occurrences(
    ws: Workspace,
    type: string,
    calendar: RecordJobCalendar,
    options?: { first?: number; after?: number; signal?: AbortSignal },
  ): Promise<number[]>;
  /** Review the exact changes and execute them one atomic group at a time. */
  batch(
    ws: Workspace,
    request: RecordJobBatch,
    options?: { signal?: AbortSignal },
  ): Promise<RecordScheduleResult>;
  /** Revisit retained changes after an event, or all retained changes with null.
   * Each trigger processes a given event at most once. */
  replay(
    ws: Workspace,
    schedule: RecordScheduleRef,
    afterEventId: string | null,
    options?: { signal?: AbortSignal },
  ): Promise<RecordScheduleResult>;
  list(
    ws: Workspace,
    type: string,
    options?: RecordJobPage,
  ): Promise<{ items: RecordSchedule[]; next?: string }>;
  runs(
    ws: Workspace,
    key: RecordKey,
    options?: RecordJobPage & { summary?: true },
  ): Promise<{
    summary?: RecordJobSummary;
    schedule: RecordSchedule;
    items: RecordJobRun[];
    next?: string;
  }>;
  schedule(
    ws: Workspace,
    request: RecordKey & { draft: RecordScheduleDraft },
    options?: { signal?: AbortSignal },
  ): Promise<RecordScheduleResult>;
  pause(
    ws: Workspace,
    schedule: RecordScheduleRef,
    options?: { signal?: AbortSignal },
  ): Promise<RecordScheduleResult>;
  resume(
    ws: Workspace,
    schedule: RecordScheduleRef,
    options?: { signal?: AbortSignal },
  ): Promise<RecordScheduleResult>;
  cancel(
    ws: Workspace,
    schedule: RecordScheduleRef,
    options?: { signal?: AbortSignal },
  ): Promise<RecordScheduleResult>;
  /** Cancel remaining work across this execution, including already claimed siblings. */
  cancelChain(
    ws: Workspace,
    schedule: RecordScheduleRef,
    job: string,
    options?: { signal?: AbortSignal },
  ): Promise<RecordScheduleResult>;
  cancelRun(
    ws: Workspace,
    schedule: RecordScheduleRef,
    job: string,
    options?: { signal?: AbortSignal },
  ): Promise<RecordScheduleResult>;
  retry(
    ws: Workspace,
    schedule: RecordScheduleRef,
    job: string,
    options?: { signal?: AbortSignal },
  ): Promise<RecordScheduleResult>;
}
