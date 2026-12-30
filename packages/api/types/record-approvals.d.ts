import type { Workspace } from "./common.js";
import type {
  RecordCell,
  RecordKey,
  RecordValues,
} from "./structured-records.js";

export interface RecordApprovalUpdate {
  id: string;
  /** Current revision from records.get(), or null to propose a new scoped root. */
  version: string | null;
  values: Record<string, RecordCell | null>;
}
export interface RecordApprovalDraft {
  reviewers: readonly string[];
  /** A positive threshold no greater than the number of reviewers. */
  required: "one" | "all" | number;
  /** UTC milliseconds, at most seven days away. */
  expiresAt: number;
  updates: readonly RecordApprovalUpdate[];
}

export interface RecordApprovalRef extends RecordKey {
  /** Immutable proposal revision. A replacement has a new revision. */
  revision: string;
}
export interface RecordApproval extends RecordApprovalRef {
  requester: string;
  reviewers: string[];
  required: number;
  expiresAt: number;
  state:
    | "pending"
    | "cancelled"
    | "applied"
    | "failed"
    | "rejected"
    | "expired"
    | "invalidated";
  operationId?: string;
}
export interface RecordDecision {
  reviewer: string;
  kind: "approve" | "reject" | "withdraw";
  at: number;
  reason?: string;
}
export interface RecordApprovalDetails extends RecordApproval {
  /** Exact changed fields for a currently valid pending request. */
  updates: (RecordApprovalUpdate & { before: RecordValues })[];
  decisions: RecordDecision[];
}
export interface RecordApprovalNotice extends RecordApprovalRef {
  eventId: string;
  kind:
    | "submit"
    | "revise"
    | "approve"
    | "reject"
    | "withdraw"
    | "cancel"
    | "applied"
    | "failed"
    | "expired";
  at: number;
}
export interface RecordApprovalOptions {
  first?: number;
  after?: string;
  signal?: AbortSignal;
}
export interface RecordApprovals {
  /** Use a fresh request ID from records.allocateId(). */
  submit(
    ws: Workspace,
    input: RecordKey & { draft: RecordApprovalDraft },
    options?: { signal?: AbortSignal },
  ): Promise<RecordApproval | "cancelled">;
  revise(
    ws: Workspace,
    input: RecordApprovalRef & { draft: RecordApprovalDraft },
    options?: { signal?: AbortSignal },
  ): Promise<RecordApproval | "cancelled">;
  get(
    ws: Workspace,
    key: RecordKey,
    options?: { signal?: AbortSignal },
  ): Promise<RecordApprovalDetails>;
  pending(
    ws: Workspace,
    type: string,
    options?: RecordApprovalOptions,
  ): Promise<{ items: RecordApproval[]; next?: string }>;
  /** Participant notifications for current request revisions, newest first. */
  updates(
    ws: Workspace,
    type: string,
    options?: RecordApprovalOptions,
  ): Promise<{ items: RecordApprovalNotice[]; next?: string }>;
  decide(
    ws: Workspace,
    input: RecordApprovalRef & {
      decision: "approve" | "reject";
      reason?: string;
    },
    options?: { signal?: AbortSignal },
  ): Promise<RecordApproval | "cancelled">;
  withdraw(
    ws: Workspace,
    input: RecordApprovalRef & { reason?: string },
    options?: { signal?: AbortSignal },
  ): Promise<RecordApproval | "cancelled">;
  cancel(
    ws: Workspace,
    input: RecordApprovalRef & { reason?: string },
    options?: { signal?: AbortSignal },
  ): Promise<RecordApproval | "cancelled">;
}
