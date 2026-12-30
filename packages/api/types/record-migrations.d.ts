import type { Disposable, Workspace } from "./common.js";

export interface RecordFieldRename {
  from: string;
  to: string;
}
export interface RecordMigrationOptions {
  fromVersion: number;
  direction?: "upgrade" | "rollback";
  renames?: RecordFieldRename[];
  signal?: AbortSignal;
}
export interface RecordMigrationProgress {
  completed: number;
  total: number;
}
export interface RecordMigrationApply {
  signal?: AbortSignal;
  /** A durable cursor, reported after each validation page. */
  onProgress?: (progress: RecordMigrationProgress) => void;
}
export interface RecordMigrationPreview
  extends Disposable, RecordMigrationProgress {
  type: string;
  fromVersion: number;
  toVersion: number;
  direction: "upgrade" | "rollback";
  renames: RecordFieldRename[];
  /** Independent optional fields added by this upgrade or omitted on exact rollback. */
  optional: string[];
  /** One native review. After interruption obtain a fresh preview to resume. */
  apply(options?: RecordMigrationApply): Promise<"complete" | "cancelled">;
}
export interface RecordMigrations {
  /** Target is the registered schema plus approved workspace fields loaded for this account. */
  previewMigration(
    workspace: Workspace,
    type: string,
    options: RecordMigrationOptions,
  ): Promise<RecordMigrationPreview>;
}
