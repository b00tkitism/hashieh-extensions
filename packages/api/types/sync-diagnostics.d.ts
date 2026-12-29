import type { Disposable, Workspace } from "./common.js";

export interface SyncQuery {
  /** Up to 32 distinct active notes. Omit for workspace connectivity alone. */
  docIds?: readonly string[];
  signal?: AbortSignal;
}

export interface SyncNoteState {
  docId: string;
  status: "synced" | "saving" | "syncing" | "waiting" | "stalled" | "unknown";
  problem:
    | "quota"
    | "storage"
    | "permission"
    | "removed"
    | "size"
    | "network"
    | "sync"
    | null;
  /** Time in milliseconds since epoch at which this device last verified
   * successful delivery. Local workspaces count a completed local save. */
  lastSuccessAt: number | null;
  /** Which native operation can be reviewed. Update rights are checked separately. */
  retry: "local" | "note" | null;
}

export interface SyncSnapshot {
  status: "ready" | "offline" | "permission_denied" | "unavailable";
  connection:
    | "local"
    | "online"
    | "connecting"
    | "reconnecting"
    | "offline"
    | "unknown";
  /** Counts cover only the requested notes. Null means missing or incomplete information. */
  pending: number | null;
  stalled: number | null;
  /** Most recent verified completion in this sample. */
  lastSuccessAt: number | null;
  notes: readonly SyncNoteState[];
}

export type SyncRetry = { kind: "workspace" } | { kind: "note"; docId: string };
export type SyncRetryResult = "requested" | "cancelled";

/** Feature sync-diagnostics. Read with sync.read, plus notes.read for note IDs.
 * Every retry requires sync.retry and a new host confirmation. */
export interface SyncDiagnostics {
  status(ws: Workspace, query?: SyncQuery): Promise<SyncSnapshot>;
  watch(
    ws: Workspace,
    query: SyncQuery,
    listener: (snapshot: SyncSnapshot) => void,
  ): Disposable;
  requestRetry(
    ws: Workspace,
    target: SyncRetry,
    options?: { signal?: AbortSignal },
  ): Promise<SyncRetryResult>;
}
