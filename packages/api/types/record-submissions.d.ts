import type { Workspace } from "./common.js";
import type { RecordValues } from "./structured-records.js";

export interface SubmissionOptions {
  /** Aborting after dispatch stops the wait. Refresh the list before trying again. */
  signal?: AbortSignal;
}
export interface SubmissionDraft {
  type: string;
  /** Up to 16 ordinary writable field names. Disjoint from fixed. */
  fields: readonly string[];
  /** Server-set values. Submitters cannot supply or override these keys. */
  fixed?: RecordValues;
  /** Anonymous use is never implicit. */
  audience: "signed-in" | "invited" | "anonymous";
  /** Required only for invited. A verified account email must match. No mail is sent. */
  inviteEmail?: string;
  /** Unix milliseconds within the next 30 days. */
  expiresAt: number;
  /** Stable public ID with a separate, host-issued write credential. */
  persistent?: true;
  /** Accepted submissions per lease, from 1 to 1000. */
  limit: number;
}
export interface SubmissionEndpoint {
  /** Public routing ID for POST /api/extension-submissions. */
  endpoint: string;
  /** Opaque management revision. Refresh before requesting revocation. */
  version: string;
  type: string;
  fields: readonly string[];
  audience: SubmissionDraft["audience"];
  expiresAt: number;
  limit: number;
  accepted: number;
  /** Present only for endpoints that can be renewed in place. */
  persistent?: true;
  suspended?: boolean;
  /** Latest reported readiness. The server independently rechecks every write. */
  active: boolean;
}
export interface SubmissionAudit {
  endpoint: string;
  action: "enable" | "renew" | "rotate" | "suspend" | "revoke";
  at: number;
  byYou: boolean;
  /** Successful submissions before this change. */
  accepted: number;
}
export interface RecordSubmissions {
  /** Online admin operations only. Requires records.read, records.write,
   * records.manage and records.submissions. No submission contents returned. */
  list(
    ws: Workspace,
    type: string,
    options?: SubmissionOptions,
  ): Promise<SubmissionEndpoint[]>;
  enable(
    ws: Workspace,
    draft: SubmissionDraft,
    options?: SubmissionOptions,
  ): Promise<SubmissionEndpoint | "cancelled">;
  /** The original owner must resubmit the same type, audience, fields and constants.
   * Each renewal replaces the caller credential and renews the allowance. */
  renew(
    ws: Workspace,
    endpoint: SubmissionEndpoint,
    draft: SubmissionDraft & { persistent: true },
    options?: SubmissionOptions,
  ): Promise<SubmissionEndpoint | "cancelled">;
  /** Replace the credential while keeping the current limit and expiry. */
  rotate(
    ws: Workspace,
    endpoint: SubmissionEndpoint,
    options?: SubmissionOptions,
  ): Promise<SubmissionEndpoint | "cancelled">;
  /** Deny new submissions and retries until a reviewed renewal. */
  suspend(
    ws: Workspace,
    endpoint: SubmissionEndpoint,
    options?: SubmissionOptions,
  ): Promise<SubmissionEndpoint | "cancelled">;
  /** Latest 64 management actions within 90 days. */
  audit(
    ws: Workspace,
    type: string,
    options?: SubmissionOptions,
  ): Promise<SubmissionAudit[]>;
  revoke(
    ws: Workspace,
    endpoint: SubmissionEndpoint,
    options?: SubmissionOptions,
  ): Promise<"revoked" | "cancelled">;
}
