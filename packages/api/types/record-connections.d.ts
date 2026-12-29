import type { Workspace } from "./common.js";

export interface RecordConnectionScope {
  /** Fields this service may supply on record creation. Use [] to disable incoming events. */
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
  /** Shows a fresh native review for the exact requested scopes. */
  change(
    ws: Workspace,
    input: { type: string; step: RecordConnectionChange },
    options?: { signal?: AbortSignal },
  ): Promise<RecordConnection | "cancelled">;
}
