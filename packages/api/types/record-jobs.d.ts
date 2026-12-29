import type { Workspace } from "./common.js";
import type {
  RecordCell,
  RecordKey,
  RecordValues,
} from "./structured-records.js";

export type RecordActionMapping = { from: number; field: string; into: string };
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
  | { kind: "notify"; from: number }
  | {
      kind: "request";
      from: number;
      connection: string;
      fields: readonly string[];
    };
export interface RecordScheduleDraft {
  version: 1;
  /** UTC milliseconds. A daily repeat keeps the first run's local wall time. */
  startAt: number;
  expiresAt: number;
  timeZone: string;
  repeat?: "daily" | { minutes: number };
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
    | "replay";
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
  history: RecordJobAttempt[];
};
export interface RecordJobPage {
  first?: number;
  after?: string;
  signal?: AbortSignal;
}
export type RecordScheduleResult = RecordSchedule | "cancelled";
export interface RecordJobs {
  list(
    ws: Workspace,
    type: string,
    options?: RecordJobPage,
  ): Promise<{ items: RecordSchedule[]; next?: string }>;
  runs(
    ws: Workspace,
    key: RecordKey,
    options?: RecordJobPage,
  ): Promise<{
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
