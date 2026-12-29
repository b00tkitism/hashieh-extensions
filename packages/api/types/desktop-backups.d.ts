import type { Workspace } from "./common.js";

export type DesktopBackupStage =
  | "checking"
  | "selecting"
  | "review"
  | "writing"
  | "done";

export interface DesktopBackupOptions {
  /** Stop a pending picker or review. A committed copy cannot be rolled back. */
  readonly signal?: AbortSignal;
  readonly onProgress?: (stage: DesktopBackupStage) => void;
}

export type DesktopBackupSkip =
  | "invalid-workspace"
  | "unsupported-file"
  | "missing-archive";

export interface DesktopBackupResult {
  readonly status: "completed" | "cancelled" | "skipped";
  /** The selected database is copied in full or skipped as a unit. */
  readonly skipped: readonly DesktopBackupSkip[];
  /** A successful import or recovery adds a new local workspace. */
  readonly newWorkspaceId?: string;
}

/** Desktop only. No path, backup inventory or file contents are returned. */
export interface DesktopBackups {
  /** Show the app's Archived Workspaces settings page. Requires settings.open. */
  openBackups(options?: DesktopBackupOptions): Promise<void>;
  /** Save a full backup of the current local workspace. Requires workspaces.export and notes.read. */
  requestExport(
    ws: Workspace,
    options?: DesktopBackupOptions,
  ): Promise<DesktopBackupResult>;
  /** Import a user-selected file. Requires workspaces.import and workspaces.create. */
  requestImport(options?: DesktopBackupOptions): Promise<DesktopBackupResult>;
  /** Recover an archive selected by the user. Requires workspaces.import and workspaces.create. */
  requestRecovery(options?: DesktopBackupOptions): Promise<DesktopBackupResult>;
}
