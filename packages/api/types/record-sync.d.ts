import type { Workspace } from "./common.js";
import type {
  RecordCell,
  RecordIssue,
  RecordValues,
} from "./structured-records.js";

export interface RecordSyncSource {
  type: string;
  source: string;
}
export interface RecordSyncPoint {
  /** Opaque conditional-write token for this session and policy. */
  version: string;
  /** Stable event origin, scoped to this source. */
  origin: string;
  /** A non-secret external position. Null means no position. */
  cursor: string | null;
}
export interface RecordSyncMapping {
  id: string;
  externalId: string;
  /** The current row revision. */
  version: string;
}
export type RecordSyncBinding =
  | (RecordSyncMapping & { action: "bind" | "unbind" })
  | (RecordSyncMapping & {
      action: "update";
      values: Record<string, RecordCell | null>;
    })
  | { action: "create"; id: string; externalId: string; values: RecordValues };

export interface RecordSyncAdvance extends RecordSyncSource {
  /** Null requires a new source. Otherwise supply the checkpoint version. */
  expected: string | null;
  cursor: string | null;
  /** Atomically link, unlink, or write one record and link it. */
  binding?: RecordSyncBinding;
}
export type RecordSyncResult =
  | "cancelled"
  | { status: "conflict" }
  | { status: "invalid"; issues: RecordIssue[] }
  | {
      status: "saved";
      point: RecordSyncPoint;
      mapping?: RecordSyncMapping;
      operationId?: string;
    };

export interface RecordSync {
  checkpoint(
    ws: Workspace,
    input: RecordSyncSource,
    options?: { signal?: AbortSignal },
  ): Promise<RecordSyncPoint | null>;
  mapping(
    ws: Workspace,
    input: RecordSyncSource & ({ id: string } | { externalId: string }),
    options?: { signal?: AbortSignal },
  ): Promise<RecordSyncMapping | null>;
  advance(
    ws: Workspace,
    input: RecordSyncAdvance,
    options?: { signal?: AbortSignal },
  ): Promise<RecordSyncResult>;
}
