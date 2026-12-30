import type { Workspace } from "./common.js";
import type { RecordBulkChange } from "./record-bulk.js";
import type { RecordPosition } from "./record-hierarchy.js";
import type { RecordIssue, RecordKey, RecordRef } from "./structured-records.js";

export type RecordTransactionChange =
  | RecordBulkChange
  | (RecordRef & { action: "remove" })
  | (RecordRef & {
      action: "move";
      destination: RecordPosition & { scope?: string };
    });

export interface TransactionEndpoint extends RecordKey {
  /** null is legal only for a record created by this transaction. */
  version: string | null;
}

export type TransactionRelationship = {
  /** The registered type that declares this relationship. */
  type: string;
  key: string;
  from: TransactionEndpoint;
  to: TransactionEndpoint;
} & ({ action: "link" } | { action: "unlink"; id: string });

export type RecordTransaction = {
  /** Allocate once, before the first attempt. Reuse only with the same changes. */
  retryKey: string;
  /** Optional UUID for a synchronization source. */
  origin?: string;
  /** One or more distinct records. Each relationship counts toward the limit of 16. */
  changes: readonly RecordTransactionChange[];
  /** Requires record-mixed-transactions. Only same-workspace record endpoints. */
  relationships?: readonly TransactionRelationship[];
};
export type RecordCommit =
  | {
      status: "committed";
      operationId: string;
      /** On deletion, version is the last live revision. */
      items: (RecordRef & { changed: boolean; removed?: true })[];
      relationships?: { type: string; id: string; action: "link" | "unlink" }[];
    }
  | {
      status: "rejected";
      /** Zero based. Relationship indexes follow the last record change. */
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
