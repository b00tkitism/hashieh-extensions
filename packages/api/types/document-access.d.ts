import type { Disposable, Workspace } from "./common.js";

/** Only these direct roles may be requested. */
export type GrantRole = "reader" | "commenter" | "editor" | "manager";
export type DocumentRole = GrantRole | "external" | "owner" | "none";
export type DocumentAction =
  | "read"
  | "copy"
  | "readProperties"
  | "readComments"
  | "readGrants"
  | "duplicate"
  | "readHistory"
  | "comment"
  | "updateProperties"
  | "edit"
  | "readAnalytics"
  | "readViewers"
  | "publish"
  | "unpublish"
  | "trash"
  | "restore"
  | "delete"
  | "manageGrants"
  | "moderateComments"
  | "transferOwnership"
  | "preview";

export interface DocumentRights {
  role: DocumentRole;
  /** Server permissions at the time of this read. Quotas and policy still apply. */
  allowed: DocumentAction[];
}

export interface DocumentGrant {
  id: string;
  name: string;
  /** Current workspace member. False for a guest or former member. */
  member: boolean;
  /** False for a disabled or unavailable account with a remaining direct grant. */
  available: boolean;
  /** Null if the person has no direct grant. */
  direct: DocumentRole | null;
  effective: DocumentRights;
}

export interface DocumentAccessPage {
  defaults: {
    /** Configured workspace role for ordinary members on new notes. */
    workspace: DocumentRole;
    /** A note-specific member default, or null to inherit. */
    note: DocumentRole | null;
    /** Ordinary member without an explicit grant, including public access. */
    member: DocumentRights;
    /** Visitor without workspace membership or a grant. */
    public: DocumentRights;
  };
  items: DocumentGrant[];
  nextAfter?: string;
}

/**
 * Current cloud workspace. Check env.supports("document-grants").
 * All operations require grants.read, members.read and current rights to
 * see members and note permissions. Each change also requires grants.manage
 * and its own host confirmation. A disconnect invalidates the approval.
 */
export interface DocumentAccess {
  /** Members with access and all direct user grants. Default 25, maximum 50. */
  list(
    workspace: Workspace,
    id: string,
    options?: { after?: string; limit?: number; signal?: AbortSignal },
  ): Promise<DocumentAccessPage>;
  /** Invalidation only. Clear old results and list again after a callback. */
  onDidChange(workspace: Workspace, id: string, fn: () => void): Disposable;
  /** An active member without an existing direct grant. */
  requestGrant(
    workspace: Workspace,
    id: string,
    userId: string,
    role: GrantRole,
    options?: { signal?: AbortSignal },
  ): Promise<"granted" | "cancelled">;
  /** Replace one existing direct grant. Cannot change ownership. */
  requestChangeRole(
    workspace: Workspace,
    id: string,
    userId: string,
    role: GrantRole,
    options?: { signal?: AbortSignal },
  ): Promise<"changed" | "cancelled">;
  /** Remove a direct grant. The remaining rights may be greater. */
  requestRevoke(
    workspace: Workspace,
    id: string,
    userId: string,
    options?: { signal?: AbortSignal },
  ): Promise<"revoked" | "cancelled">;
}
