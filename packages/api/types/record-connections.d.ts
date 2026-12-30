import type { Workspace } from "./common.js";

export type RecordServiceAction = "create" | "update" | "delete";
export interface RecordServiceSync {
  receive: readonly RecordServiceAction[];
  send: readonly RecordServiceAction[];
}
export interface RecordServiceCheckpoint {
  record: string;
  externalId: string;
  /** Last service revision accepted for this pair. */
  revision: number;
  /** Opaque conditional decision token. Refresh after any change. */
  token: string;
  state: "current" | "changed" | "awaiting" | "removed" | "conflict";
  incoming?: "update" | "delete";
  deletedLocally?: true;
}
export interface RecordServiceDecision {
  type: string;
  id: string;
  record: string;
  token: string;
  change: "update" | "delete";
  deletedLocally?: true;
  accept: "local" | "remote";
}

export interface RecordConnectionScope {
  /** Optional scoped type boundary for both directions. Requires record-selective-authorization. */
  recordScope?: string;
  /** Only for an operator-enabled service. Each direction is reviewed separately. */
  sync?: RecordServiceSync;
  /** Fields this service may supply on creation or an approved update. Use [] to disable incoming events. */
  receive: readonly string[];
  /** Allowed outgoing fields. A separate delivery approval is required. */
  send: readonly string[];
  /** Unix milliseconds. Authorization lasts at most 90 days. */
  expiresAt: number;
}
export interface RecordConnectionProfile extends RecordConnectionScope {
  id: string;
  service: string;
  account: string;
  /** Operator-controlled event mapping. Definitions never enter the SDK. */
  mapped?: boolean;
  /** Approved HTTPS origin only, when outgoing fields are enabled. */
  origin?: string;
}
export interface RecordConnection extends RecordConnectionProfile {
  /** Server-generated public revision. Changes on every authorization, suspension or revocation. */
  revision: string;
  state:
    | "active"
    | "expired"
    | "revoked"
    | "suspended"
    | "renewal_required"
    | "unavailable";
  /** The next contiguous incoming event position, starting at 1. */
  next: number;
  lastReceivedAt?: number;
  lastSentAt?: number;
}
export type RecordConnectionChange =
  | ({ action: "link"; id: string } & RecordConnectionScope)
  | ({ action: "renew"; id: string; revision: string } & RecordConnectionScope)
  | { action: "revoke"; id: string; revision: string };
export interface RecordConnectionReceipt {
  eventId: string;
  sequence: number;
  /** When the server applied this event, in Unix milliseconds. */
  at: number;
}
export interface RecordConnectionReceipts {
  items: RecordConnectionReceipt[];
  /** Use as before for the next page of older receipts. */
  next?: number;
}
export interface RecordConnections {
  /** Configured accounts for this workspace, extension, owner and record type. */
  available(
    ws: Workspace,
    type: string,
    options?: { signal?: AbortSignal },
  ): Promise<RecordConnectionProfile[]>;
  list(
    ws: Workspace,
    type: string,
    options?: { signal?: AbortSignal },
  ): Promise<RecordConnection[]>;
  /** The last 30 days of accepted events, newest first. first defaults to 25 and cannot exceed 50. */
  receipts(
    ws: Workspace,
    input: { type: string; id: string; first?: number; before?: number },
    options?: { signal?: AbortSignal },
  ): Promise<RecordConnectionReceipts>;
  /** ID-sorted checkpoints in the current authorized subset. */
  progress(
    ws: Workspace,
    input: { type: string; id: string; first?: number; after?: string },
    options?: { signal?: AbortSignal },
  ): Promise<{ items: RecordServiceCheckpoint[]; next?: string }>;
  /** Requires explicit user review of the exact conflict. */
  reconcile(
    ws: Workspace,
    input: RecordServiceDecision,
    options?: { signal?: AbortSignal },
  ): Promise<"reconciled" | "cancelled">;
  /** Shows a fresh native review for the exact requested scopes. */
  change(
    ws: Workspace,
    input: { type: string; step: RecordConnectionChange },
    options?: { signal?: AbortSignal },
  ): Promise<RecordConnection | "cancelled">;
}
