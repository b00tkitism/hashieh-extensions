import type { Workspace } from "./common.js";
import type { User } from "./organisation.js";

export type MembershipRole = "admin" | "collaborator";

/** The id belongs to the recipient. No invitation token or email address.
 * The name may be empty for an unregistered recipient. */
export interface PendingMembership extends User {
  source: "link" | "email";
  role: MembershipRole;
  status: "invited" | "needs-review" | "waiting-for-seat";
  /** Unix time in milliseconds. */
  createdAt: number;
}

export interface PendingMembershipPage {
  items: PendingMembership[];
  /** Pass back as after. Missing on the final page. */
  next?: string;
}

/**
 * Check env.supports("membership-admin"). Online, current cloud workspace
 * only. Requires members.read, membership.read and member management rights.
 * Each change requires fresh host confirmation. Invitations and approvals
 * require a free seat. They never increase the seat limit.
 * A timeout after sending can
 * leave the outcome unknown. Read the current state before trying again.
 */
export interface Membership {
  /** Page by recipient ID. The default limit is 25, maximum 50. */
  listPending(
    workspace: Workspace,
    options?: { after?: string; limit?: number; signal?: AbortSignal },
  ): Promise<PendingMembershipPage>;
  /** Requires membership.invite. One address. "invited" means the server
   * created the invitation, not that the recipient received the email. */
  requestInvite(
    workspace: Workspace,
    email: string,
    options?: { signal?: AbortSignal },
  ): Promise<"invited" | "cancelled">;
  /** Requires membership.manage. Only a link request awaiting review. */
  requestApprove(
    workspace: Workspace,
    userId: string,
    options?: { signal?: AbortSignal },
  ): Promise<"approved" | "cancelled">;
  /** Requires membership.manage. Cancel an invitation or decline a request.
   * Cannot remove a person who has already joined. */
  requestDismiss(
    workspace: Workspace,
    userId: string,
    options?: { signal?: AbortSignal },
  ): Promise<"dismissed" | "cancelled">;
  /** Requires membership.manage. Only an active member other than the
   * current account or the owner. Administrators may need extra rights. */
  requestRemove(
    workspace: Workspace,
    userId: string,
    options?: { signal?: AbortSignal },
  ): Promise<"removed" | "cancelled">;
  /** Requires membership.manage and permission to manage administrators.
   * Cannot change the owner, the current account or a pending role. */
  requestChangeRole(
    workspace: Workspace,
    userId: string,
    role: MembershipRole,
    options?: { signal?: AbortSignal },
  ): Promise<"changed" | "cancelled">;
}
