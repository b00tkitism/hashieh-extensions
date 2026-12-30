import type { Disposable, Workspace } from "./common.js";
import type { RecordBulkItem, RecordBulkOutcome } from "./record-bulk.js";
import type { RecordKey } from "./structured-records.js";

export interface RecordAttachmentTarget extends RecordKey {
  field: string;
}

export interface RecordAttachmentRef extends RecordAttachmentTarget {
  /** The current opaque attachment ID in the record. */
  file: string;
}

export interface RecordAttachmentOptions {
  /** Stop this transfer. Cancellation of an unfinished upload requests cleanup. */
  signal?: AbortSignal;
  /** Raw bytes transferred or recovered from a previous attempt. Await the
   * method itself for final integrity and permission checks. */
  onProgress?: (progress: { completed: number; total: number }) => void;
}

export interface RecordArchiveOptions {
  signal?: AbortSignal;
  onProgress?: (progress: RecordArchiveProgress) => void;
}

export interface RecordArchiveProgress {
  stage: "export" | "verify";
  type?: string;
  completed: number;
  total: number;
}

export interface RecordArchiveSummary {
  types: string[];
  records: number;
  files: number;
  /** Present when the archive includes independently reviewed typed links. */
  relationships?: number;
  bytes: number;
}

export interface RecordArchiveResult extends RecordArchiveSummary {
  status: "saved" | "started" | "cancelled";
  warnings: ("transition" | "references" | "retired")[];
}

export interface RecordArchiveField {
  type: string;
  from: string;
  to: string;
}
/** Map one source UUID in a single type. All other IDs are preserved. */
export interface RecordArchiveId {
  type: string;
  from: string;
  to: string;
}

/** Caller-storable progress, never a permission or a copy of record values.
 * Keep the original file and ordered ID and field maps separately. */
export interface RecordRestoreCheckpoint {
  version: 1;
  fingerprint: string;
  /** Acknowledged record and deferred-reference positions. */
  offset: number;
  /** Exclusive end of a verified page that might have been sent.
   * Only this bounded range permits an exact content match on retry. */
  pending?: number;
  /** Acknowledged relationship positions. */
  links: number;
}

export interface RecordImportOptions extends RecordArchiveOptions {
  /** Check env.supports("record-archive-resume"). Opt into sequential
   * recovery. Requires the default reject policy. Use the same immutable
   * input on retry. Completed data is checked again under current grants. */
  restore?: {
    ids?: readonly RecordArchiveId[];
    checkpoint?: RecordRestoreCheckpoint;
  };
  /** Existing record IDs default to rejection. Merging supplies only the fields
   * present in the archive and preserves every other destination field. */
  duplicates?: "reject" | "skip" | "merge";
  fields?: readonly RecordArchiveField[];
}
export interface RecordImportPreview extends Disposable {
  /** Present only for restore previews. Save before applying each
   * batch and after each finished page or relationship batch. Each call
   * returns a detached copy. A checkpoint cannot advance a live preview. */
  checkpoint?(): RecordRestoreCheckpoint;
  formatVersion: 1;
  referenceUpdates: number;
  extensionVersion: string;
  summary: RecordArchiveSummary;
  /** Restore up to 16 links for one relationship owner after the rows have
   * been restored. The offset is independent of page(). Each write requires
   * approval. Native note and block links stay in the original workspace. */
  restoreRelationships(
    options?: RecordImportPageOptions,
  ): Promise<{
    status: "saved" | "cancelled";
    completed: number;
    next?: number;
  }>;
  /** Zero-based offset, first 1–16. Loading a new page closes the prior one.
   * For restore, omit offset or use the current checkpoint position. */
  page(options?: RecordImportPageOptions): Promise<RecordImportPage>;
}
export interface RecordImportPageOptions {
  offset?: number;
  first?: number;
  signal?: AbortSignal;
}
export interface RecordImportPage extends Disposable {
  stage: "records" | "references";
  items: RecordBulkItem[];
  skipped: RecordKey[];
  next?: number;
  /** Host approval is required for staging files and again for the exact rows. */
  apply(options?: { signal?: AbortSignal }): Promise<RecordBulkOutcome>;
}
export interface RecordArchives {
  /** Call during a user gesture. Verification and preview never write files or records. */
  previewImport(
    ws: Workspace,
    options?: RecordImportOptions,
  ): Promise<RecordImportPreview | "cancelled">;
  /** Check env.supports("record-archives"). Host-confirmed export of every
   * registered type, using the active workspace and extension only. */
  exportArchive(
    ws: Workspace,
    options?: RecordArchiveOptions,
  ): Promise<RecordArchiveResult>;
  /** Stage one non-empty blob. Local workspaces and standard shared grants
   * accept up to 2 MiB. Check quotas() for higher shared limits. Repeat with
   * the same target and bytes to resume an interrupted shared upload.
   * Publish the returned UUID with create, update or previewBulk within 15 minutes.
   * Requires records.read, records.write and records.files.write. */
  stageAttachment(
    ws: Workspace,
    target: RecordAttachmentTarget,
    blob: Blob,
    options?: RecordAttachmentOptions,
  ): Promise<string>;
  /** Requires records.read and records.files.read. The record and field must
   * still be visible and the file must still be attached at that field. */
  readAttachment(
    ws: Workspace,
    ref: RecordAttachmentRef,
    options?: RecordAttachmentOptions,
  ): Promise<Blob>;
}
