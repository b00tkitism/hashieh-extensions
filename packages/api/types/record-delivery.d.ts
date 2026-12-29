import type { Workspace } from "./common.js";
export type RecordDeliveryChannel = "inbox" | "mobile" | "desktop" | "email";
export type RecordDeliveryKind = "follow" | "send";
export type RecordDeliverySettings =
  | {
      action: "follow";
      channels: readonly RecordDeliveryChannel[];
      actions: readonly ("create" | "update" | "scheduled")[];
      record?: string;
    }
  | {
      action: "send";
      connection: string;
      fields: readonly string[];
      actions: readonly ("create" | "update" | "delete")[];
    };
export type RecordRouteChange =
  | ({ id: string; revision?: string } & RecordDeliverySettings)
  | {
      action: "mute" | "remove";
      kind: RecordDeliveryKind;
      id: string;
      revision: string;
    };
export type RecordDeliveryRoute = {
  id: string;
  revision: string;
  type: string;
  kind: RecordDeliveryKind;
  state: "active" | "muted" | "inactive";
  updatedAt: number;
  owner: string;
  settings?: RecordDeliverySettings;
};
export type RecordDeliveryState =
  | "pending"
  | "running"
  | "sent"
  | "queued"
  | "failed"
  | "revoked"
  | "skipped"
  | "expired";
export type RecordDeliveryReason =
  | "permission_denied"
  | "stale"
  | "disabled"
  | "unavailable"
  | "delivery_failed"
  | "expired"
  | "abandoned"
  | "limit"
  | "cancelled"
  | "changed"
  | "read";
export type RecordDeliveryReceipt = {
  id: string;
  event: string;
  channel: RecordDeliveryChannel | "request";
  connection?: string;
  state: RecordDeliveryState;
  attempts: number;
  createdAt: number;
  nextAt?: number;
  reason?: RecordDeliveryReason;
  history: {
    at: number;
    state: RecordDeliveryState;
    attempt: number;
    reason?: RecordDeliveryReason;
  }[];
};
export interface RecordDelivery {
  /** The caller's personal subscription, or their approved service rules. */
  list(
    ws: Workspace,
    type: string,
    kind: RecordDeliveryKind,
    options?: { signal?: AbortSignal },
  ): Promise<RecordDeliveryRoute[]>;
  /** Confirm changes to one rule. Replace or resume by supplying its revision. */
  change(
    ws: Workspace,
    request: { type: string; change: RecordRouteChange },
    options?: { signal?: AbortSignal },
  ): Promise<RecordDeliveryRoute | "cancelled" | "removed">;
  /** Inspect receipt metadata only. Newest first with an opaque paging cursor. */
  history(
    ws: Workspace,
    type: string,
    kind: RecordDeliveryKind,
    options?: { first?: number; after?: string; signal?: AbortSignal },
  ): Promise<{ items: RecordDeliveryReceipt[]; next?: string }>;
}
