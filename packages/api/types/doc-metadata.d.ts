import type { Workspace } from "./common.js";

export interface DocMetadata {
  /** Undefined for an unknown note, one in Trash and one that the server
   * refused to this account. */
  title(ws: Workspace, id: string): string | undefined;
  /** Excludes Trash, but includes refused notes. See `DocAccess`. Trash and
   * restore invalidate the document via onDidChange; reacquire handles after a
   * restore. */
  list(ws: Workspace): string[];
}
