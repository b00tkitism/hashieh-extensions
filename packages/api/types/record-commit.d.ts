import type { Workspace } from "./common.js";
import type { RecordBulkChange } from "./record-bulk.js";
import type { RecordIssue, RecordRef } from "./structured-records.js";

export type RecordTransaction = {
  /** Allocate once, before the first attempt. Reuse only with the same changes. */
  retryKey: string;
  /** Optional UUID for a synchronization source. */
  origin?: string;
  changes: readonly RecordBulkChange[];
};
export type RecordCommit =
  | {
      status: "committed";
      operationId: string;
      items: (RecordRef & { changed: boolean })[];
    }
  | {
      status: "rejected";
      index: number;
      code:
        | "invalid"
        | "version"
        | "stale"
        | "conflict"
        | "not_found"
        | "permission_denied"
        | "limit"
        | "unavailable";
      issues?: RecordIssue[];
    };

export interface RecordTransactions {
  /** Generate a UUIDv7 retry key locally. It remains valid for 30 days. */
  allocateRetryKey(): string;
  /** Connected workspaces only. One reviewed transaction for 1–16 distinct records. */
  commit(
    ws: Workspace,
    request: RecordTransaction,
    options?: { signal?: AbortSignal },
  ): Promise<RecordCommit | "cancelled">;
  /** Recover after a lost reply using the first affected type and the original key. */
  receipt(
    ws: Workspace,
    request: { type: string; retryKey: string },
    options?: { signal?: AbortSignal },
  ): Promise<RecordCommit | null>;
}
