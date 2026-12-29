import type { Workspace } from "./common.js";

export type NativeExportFormat = "pdf" | "png" | "print" | "archive";
export type NativeTransferWarning =
  | "visual-layout"
  | "rasterized-pdf"
  | "page-archive"
  | "extension-records"
  | "workspace-data-skipped";

export interface NativeTransferProgress {
  phase:
    | "choosing"
    | "checking"
    | "reading"
    | "review"
    | "rendering"
    | "saving"
    | "importing"
    | "complete";
  /** Progress through this operation. No file paths or imported text. */
  completed: number;
  total: number;
}

export interface NativeTransferOptions {
  signal?: AbortSignal;
  onProgress?(progress: NativeTransferProgress): void;
}

export type NativeExportResult =
  | { status: "cancelled" }
  | {
      /** A browser download or print dialog can only report "started". */
      status: "started" | "saved";
      format: NativeExportFormat;
      warnings: NativeTransferWarning[];
    };

export type NativeImportResult =
  | { status: "cancelled" }
  | {
      status: "imported";
      docIds: string[];
      warnings: NativeTransferWarning[];
    };

/** Host-reviewed native exports and AFFiNE archive imports.
 * Check env.supports("native-transfer"). The extension receives no file data.
 */
export interface NativeTransfer {
  /** Requires notes.read, notes.export and permission to copy this page.
   * Attached files additionally require storage. */
  exportPage(
    ws: Workspace,
    docId: string,
    options: NativeTransferOptions & { format: NativeExportFormat },
  ): Promise<NativeExportResult>;

  /** Open the host's .bs.zip picker from a user gesture. Creates new notes
   * after review. Requires notes.import, workspace.write and storage for files.
   */
  importArchive(
    ws: Workspace,
    options?: NativeTransferOptions,
  ): Promise<NativeImportResult>;
}
