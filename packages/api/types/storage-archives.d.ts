import type { Disposable, Workspace } from "./common.js";

export type StorageSection =
  | "device"
  | "local"
  | "user"
  | "workspace"
  | "documents"
  | "files";

export interface StorageArchiveSelection {
  /** Explicit nonempty selection. Use the same selection for import. */
  sections: StorageSection[];
  /** Required for documents. Files include workspace holds and holds on these notes. */
  notes?: string[];
  signal?: AbortSignal;
}

export interface StorageSectionSummary {
  section: StorageSection;
  entries: number;
  history: number;
  bytes: number;
  /** Existing keys with a different value, binding or retained history. */
  conflicts: number;
  /** Identical entries that will be left alone during restore. */
  unchanged: number;
}

export interface StorageExport {
  status: "started" | "saved" | "cancelled";
  sections: StorageSectionSummary[];
  bytes: number;
}

export interface StorageImport extends Disposable {
  formatVersion: 1;
  extensionVersion: string;
  sections: StorageSectionSummary[];
  bytes: number;
  /** Native approval for one verified section. Existing keys are never replaced. */
  restore(
    section: StorageSection,
    options?: { signal?: AbortSignal },
  ): Promise<"restored" | "cancelled">;
}

/** Requires storage plus storage.export or storage.import and the corresponding native rights. */
export interface StorageArchives {
  exportArchive(
    workspace: Workspace,
    selection: StorageArchiveSelection,
  ): Promise<StorageExport>;
  /** Call directly from a user gesture. Dispose the preview when it is no longer needed. */
  previewImport(
    workspace: Workspace,
    selection: StorageArchiveSelection,
  ): Promise<StorageImport | "cancelled">;
}
