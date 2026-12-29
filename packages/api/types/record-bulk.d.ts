import type { Disposable, Workspace } from "./common.js";
import type {
  RecordCell,
  RecordIssue,
  RecordKey,
  RecordValues,
} from "./structured-records.js";

/** Updates require a version returned by the current record reader.
 * A null field clears its value. Creation never replaces an existing ID. */
export type RecordBulkChange = RecordKey &
  (
    | { action: "create"; values: RecordValues }
    | {
        action: "update";
        version: string;
        values: Record<string, RecordCell | null>;
      }
  );

export interface RecordBulkProgress {
  stage: "preview" | "review" | "apply" | "undo";
  completed: number;
  total: number;
}

export interface RecordBulkOptions {
  signal?: AbortSignal;
  /** A synchronous observer. Aborting stops before the next write. */
  onProgress?: (progress: RecordBulkProgress) => void;
}

export interface RecordBulkItem extends RecordKey {
  index: number;
  action: "create" | "update";
  fields: string[];
  status:
    | "ready"
    | "unchanged"
    | "stale"
    | "conflict"
    | "not_found"
    | "denied"
    | "invalid";
  issues?: RecordIssue[];
}

export interface RecordBulkResult extends Omit<RecordBulkItem, "status"> {
  status:
    | Exclude<RecordBulkItem["status"], "ready">
    | "saved"
    | "cancelled"
    | "failed"
    | "uncertain";
  /** A stable error code when a write failed or its acknowledgement was lost. */
  code?: string;
}

export interface RecordBulkOutcome extends Disposable {
  status: "finished" | "partial" | "cancelled";
  items: RecordBulkResult[];
  /** Review the inverse of successfully changed existing rows once, within
   * five minutes. New rows are never deleted or rolled back by this method. */
  undo?: (options?: RecordBulkOptions) => Promise<RecordBulkOutcome>;
}

export interface RecordBulkPreview extends Disposable {
  items: RecordBulkItem[];
  /** Request fresh confirmation for still-current ready rows. Single use.
   * Dismissal changes nothing. No write can reuse a previous confirmation. */
  apply(options?: RecordBulkOptions): Promise<RecordBulkOutcome>;
}

export interface RecordBulk {
  /** Check env.supports("record-bulk"). Best effort across 1–32 different
   * records in one workspace. Requires records.read and records.write. */
  previewBulk(
    ws: Workspace,
    changes: readonly RecordBulkChange[],
    options?: RecordBulkOptions,
  ): Promise<RecordBulkPreview>;
}
