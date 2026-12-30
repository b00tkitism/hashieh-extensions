import type { Workspace } from "./common.js";
import type { RecordQuota, RecordQuotaReport } from "./record-quota.js";
import type { RecordCache, RecordOfflinePolicy } from "./record-offline.js";
import type { ScopedPolicy } from "./record-policy-rules.js";
import type { RecordScopeAdministration, RecordScopeSettings } from "./record-scope-policy.js";
export * from "./record-scope-policy.js";
import type { RecordDrafts } from "./record-drafts.js";
import type { RecordApprovals } from "./record-approvals.js";
import type { RecordConnections } from "./record-connections.js";
import type { RecordDelivery } from "./record-delivery.js";
import type { RecordJobs } from "./record-jobs.js";
import type { RecordSync } from "./record-sync.js";
import type { RecordSubmissions } from "./record-submissions.js";
import type { RecordMigrations } from "./record-migrations.js";
import type { RecordViews } from "./record-views.js";
import type { RecordRelationships, RecordRelationship } from "./record-relationships.js";
import type { RecordHierarchy } from "./record-hierarchy.js";
import type { RecordHistory } from "./record-history.js";
import type { RecordTransactions } from "./record-commit.js";
import type { RecordQuery, RecordPage, RecordSnapshotRequest, RecordSnapshot } from "./record-query.js";
import type { RecordArchives } from "./record-archives.js";
import type { RecordBulk } from "./record-bulk.js";

export type RecordAccess = "viewer" | "editor" | "admin";
export interface RecordField {
  key: string;
  kind: "text" | "number" | "boolean" | "date" | "duration" | "url" | "choice" | "choices" | "attachment" | "reference";
  /** Required only for reference fields. Refers to a type in this extension. */
  targetType?:string;
  required?: boolean;
  unique?: boolean;
  /** Stable IDs. Translate display names in the extension. */
  options?: readonly string[];
  /** Scoped single choices only. options seeds the immutable IDs. */
  runtimeChoices?: true;
  /** Workspace fields on approved definitions only. Omit in configure(). */
  custom?: { label: string; retired?: true };
  read?: RecordAccess;
  write?: "editor" | "admin";
}
export type RecordRule =
  | {kind:"transition"; field:string; initial:readonly string[]; edges:readonly {from:string;to:string;role?:"editor"|"admin"}[]}
  | {kind:"requiredIf"; field:string; when:string; equals:string|boolean}
  | {kind:"related"; field:string; targetField:string; oneOf:readonly string[]};
export interface RecordType {
  type: string;
  version: number;
  /** Allow reviewed, optional workspace fields after these registered fields. */
  customizable?: true;
  /** Ask the server for an additional number on each new record. */
  sequence?: boolean;
  /** Shared only. A nonunique text field names the runtime access scope.
   * Inheriting children omit the field and use their declared hierarchy parent. */
  scope?: {
    field: string;
    inherit?: boolean;
    /** One to four server counters per scope. The lifetime ceiling defaults to one million. */
    counters?: { key: string; maximum?: number }[];
  };
  read?: RecordAccess;
  write?: "editor" | "admin";
  fields: readonly RecordField[];
  /** A nonunique optional self-reference and a required nonunique number. */
  hierarchy?: { parent: string; order: string };
  relationships?: readonly RecordRelationship[];
  checks?:{version:1;rules:readonly RecordRule[]};
}
/** The complete set of optional fields for one opted-in type and schema version. */
export interface RecordCustomFields {
  type: string;
  version: number;
  fields: readonly (RecordField & {
    kind: Exclude<RecordField["kind"], "attachment">;
    required?: false;
    unique?: false;
    runtimeChoices?: never;
    custom: { label: string; retired?: true };
  })[];
}
export type RecordCell = string | number | boolean | readonly string[];
export type RecordValues = Record<string, RecordCell>;
export interface RecordKey {
  type: string;
  id: string;
}
export interface RecordRef extends RecordKey {
  /** Opaque revision scoped to the current session and read grant. */
  version: string;
}
export interface RecordData extends RecordRef {
  /** The write succeeded but the current projection is unavailable. Values are
   * empty. Keep the receipt separately and call get before using the row. */
  receiptOnly?: true;
  schemaVersion: number;
  createdBy?: string;
  updatedBy?: string;
  createdAt?: number;
  updatedAt?: number;
  sequence?: number;
  /** Original server allocations. Omitted on a move outside the issuing scope or a restricted read. */
  readonly counters?: Readonly<Record<string, number>>;
  values: RecordValues;
}
export interface RecordIssue {
  field: string;
  code: "required" | "unknown" | "type" | "choice" | "duplicate" | "transition" | "reference" | "cycle" | "condition" | "approval" | "retired" | "limit";
}
export type RecordOutcome =
  | { status: "ok"; record: RecordData }
  | { status: "invalid"; issues: RecordIssue[] };
export interface PreparedRecords {
  status: "ready";
  scope: "local" | "server";
  sequence: boolean;
}
export type RecordAction = "view" | "create" | "change" | "delete" | "share" | "export" | "approve" | "administer" | "notify" | "automate" | "history";
export type RecordRoleBinding = {role:string; expiresAt?:number} & (
  | {accountId:string; native?:never}
  | {native:RecordAccess; accountId?:never}
);
export interface RecordAccessScope extends RecordScopeSettings {
  /** Stable workspace-local key. Absence or an empty membership denies access. */
  key: string;
  policies?: readonly ScopedPolicy[];
  /** Additional requirements. An assignment never grants a role outside the approved release policy. */
  bindings: readonly RecordRoleBinding[];
}
export interface RecordPolicy {
  enabled:boolean;
  roles:readonly {key:string;actions:readonly RecordAction[]}[];
  bindings:readonly RecordRoleBinding[];
  scopes?: readonly RecordAccessScope[];
  limits?: RecordQuota;
  offline?: readonly RecordOfflinePolicy[];
  /** A single role must survive every matching ancestor. [] denies access. */
  restrictions:readonly {type:string;record?:string;field?:string;roles:readonly string[]}[];
}
export interface RecordEnrollment {
  enrollmentId:string;
  policyVersion:string;
  packageVersion:string;
  packageDigest:string;
  definitions:readonly RecordType[];
  policy:RecordPolicy;
  approvedBy:string;
  approvedAt:number;
}
export interface StructuredRecords extends RecordScopeAdministration, RecordMigrations, RecordHistory, RecordTransactions, RecordBulk, RecordArchives {
  readonly views: RecordViews;
  readonly relationships: RecordRelationships;
  readonly submissions: RecordSubmissions;
  readonly approvals: RecordApprovals;
  readonly connections: RecordConnections;
  readonly sync: RecordSync;
  readonly jobs: RecordJobs;
  readonly delivery: RecordDelivery;
  readonly drafts: RecordDrafts;
  readonly hierarchy:RecordHierarchy;
  /** Online workspace administrators only. Requires records.authorize. */
  policy(ws: Workspace, options?: {signal?: AbortSignal}): Promise<RecordEnrollment|null>;
  /** Read an audited revision. Roll back by proposing its policy against the current revision. */
  policyRevision(ws:Workspace, revision:string, options?:{signal?:AbortSignal}):Promise<{current: RecordEnrollment;previous:string|null}|null>;
  /** Load this connected workspace's approved fields for subsequent record operations. */
  loadFields(ws: Workspace, type: string, options?: {signal?: AbortSignal}): Promise<RecordCustomFields>;
  /** Fresh native review for the exact build, definitions and replacement policy.
   * Proposing workspace fields additionally requires records.manage. */
  authorize(ws:Workspace, change:{expected:string|null;policy:RecordPolicy;customFields?:readonly RecordCustomFields[]}, options?:{signal?:AbortSignal}):Promise<RecordEnrollment|"cancelled">;
  /** Allocate a random ID even when disconnected. Persist a draft separately. */
  allocateId(): string;
  /** Local type and required checks on a complete draft. Uniqueness is checked at commit. */
  validate(type: string, values: Record<string, unknown>): RecordIssue[];
  /** Requires records.manage and authority to manage workspace properties. */
  prepare(ws: Workspace, type: string, options?: {signal?: AbortSignal}): Promise<PreparedRecords>;
  /** ID-ordered pages locally. Advanced selection and aggregates require a compatible server. */
  query(ws: Workspace, type:string, query?:RecordQuery, options?: {signal?: AbortSignal}):Promise<RecordPage>;
  /** Effective limits require records.read. Administrators with complete visibility also see usage. */
  quotas(ws: Workspace, type:string, options?:{signal?:AbortSignal}):Promise<RecordQuotaReport>;
  /** Deployment, local sign-in and device support. The server verifies each acquisition. */
  cacheSupport(ws: Workspace): Promise<"persistent" | "session" | "unavailable">;
  /** Session-only by default. Persisting a field subset also requires explicit workspace and device consent. */
  cache(ws: Workspace, type:string, query?:RecordQuery, options?:{signal?:AbortSignal; persist?:{fields:readonly string[]}}):Promise<RecordCache>;
  /** Open the last unexpired page on this device while disconnected. */
  restoreCache(ws: Workspace, type:string, options?:{signal?:AbortSignal}):Promise<RecordCache>;
  /** Forget the saved page, leaving drafts untouched. */
  forgetCache(ws: Workspace, type:string, options?:{signal?:AbortSignal}):Promise<void>;
  /** Shared workspace. Requires records.read and records.history. */
  asOf(ws: Workspace, type:string, input:RecordSnapshotRequest, options?: {signal?: AbortSignal}):Promise<RecordSnapshot>;
  get(ws: Workspace, ref: RecordKey, options?: {signal?: AbortSignal}): Promise<RecordData>;
  create(ws: Workspace, draft: RecordKey & {values: RecordValues}, options?: {signal?: AbortSignal}): Promise<RecordOutcome>;
  /** Fresh host review of one exact revision. Removes active files and refuses referenced records. */
  remove(ws:Workspace,record:RecordRef,options?:{signal?:AbortSignal}):Promise<"removed"|"cancelled">;
  /** Only supplied fields change. Null explicitly clears an optional field. */
  update(ws: Workspace, ref: RecordRef, patch: Record<string, RecordCell | null>, options?: {signal?: AbortSignal}): Promise<RecordOutcome>;
}
