import type { Workspace } from "./common.js";
export type RecordDeliveryChannel =
  | "inbox"
  | "mobile"
  | "desktop"
  | "email"
  | "push";
export type RecordDeliveryKind = "follow" | "send";
/** Any match qualifies this subscriber. The sender cannot provide account IDs. */
export type RecordRecipientSelector =
  | { kind: "member"; field: string }
  | { kind: "role"; role: string }
  | { kind: "subscription"; records: readonly string[] };
export type RecordDeliverySettings =
  | {
      action: "follow";
      channels: readonly RecordDeliveryChannel[];
      actions: readonly ("create" | "update" | "scheduled")[];
      record?: string;
      selectors?: readonly RecordRecipientSelector[];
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
export interface RecordPushStatus {
  /** Present on a supported native adapter. Web Push uses the browser. */
  native?: "android" | "linux";
  supported: boolean;
  transport: "unavailable" | "configured" | "disabled";
  permission: "default" | "granted" | "denied" | "unsupported";
  enabled: boolean;
}
export interface RecordDelivery {
  /** Changes require host approval. Use the push channel on each follow. */
  push(
    ws: Workspace,
    type: string,
    options: { action: "enable" | "disable" | "status"; signal?: AbortSignal },
  ): Promise<RecordPushStatus | "cancelled">;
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
