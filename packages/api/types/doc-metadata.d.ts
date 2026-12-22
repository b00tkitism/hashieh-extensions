import type { Workspace } from "./common.js";

export interface DocMetadata {
  title(ws: Workspace, id: string): string | undefined;
  /** Excludes Trash. Trash and restore invalidate the document
   * via onDidChange; reacquire handles after a restore. */
  list(ws: Workspace): string[];
}
