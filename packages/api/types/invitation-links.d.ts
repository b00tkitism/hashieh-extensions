import type { Workspace } from "./common.js";

/** A duration in 24-hour days starting at confirmation. */
export type InvitationDays = 1 | 3 | 7 | 30;

/** The invitation address never passes through the plugin. */
export type InvitationStatus =
  | { active: false }
  | { active: true; /** Unix time in milliseconds. */ expiresAt: number };

/**
 * Check env.supports("invitation-links"). Online, current cloud workspace
 * only. Requires invites.read and the account's permission to manage members.
 * Every request opens a separate host confirmation. A timeout after sending
 * a request has an uncertain outcome. Read the status again before retrying.
 */
export interface InvitationLinks {
  get(
    workspace: Workspace,
    options?: { signal?: AbortSignal },
  ): Promise<InvitationStatus>;
  /** Requires invites.manage. Only when no link is active. */
  requestGenerate(
    workspace: Workspace,
    days: InvitationDays,
    options?: { signal?: AbortSignal },
  ): Promise<"generated" | "cancelled">;
  /** Requires invites.manage. Atomically replace the active link. */
  requestRenew(
    workspace: Workspace,
    days: InvitationDays,
    options?: { signal?: AbortSignal },
  ): Promise<"renewed" | "cancelled">;
  /** Requires invites.copy. Only the host writes the actual address. */
  requestCopy(
    workspace: Workspace,
    options?: { signal?: AbortSignal },
  ): Promise<"copied" | "cancelled">;
  /** Requires invites.manage. Existing members and pending requests remain. */
  requestRevoke(
    workspace: Workspace,
    options?: { signal?: AbortSignal },
  ): Promise<"revoked" | "cancelled">;
}
