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
  warnings: ("transition" | "references")[];
}

export interface RecordArchiveField {
  type: string;
  from: string;
  to: string;
}
export interface RecordImportOptions extends RecordArchiveOptions {
  /** Existing record IDs default to rejection. Merging supplies only the fields
   * present in the archive and preserves every other destination field. */
  duplicates?: "reject" | "skip" | "merge";
  fields?: readonly RecordArchiveField[];
}
export interface RecordImportPreview extends Disposable {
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
  /** Zero-based offset, first 1–16. Loading a new page closes the prior one. */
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
  /** Stage a non-empty blob up to 2 MiB for one specific record field.
   * Publish the returned UUID with create, update or previewBulk within 15 minutes.
   * Requires records.read, records.write and records.files.write. */
  stageAttachment(
    ws: Workspace,
    target: RecordAttachmentTarget,
    blob: Blob,
    options?: { signal?: AbortSignal },
  ): Promise<string>;
  /** Requires records.read and records.files.read. The record and field must
   * still be visible and the file must still be attached at that field. */
  readAttachment(
    ws: Workspace,
    ref: RecordAttachmentRef,
    options?: { signal?: AbortSignal },
  ): Promise<Blob>;
}
