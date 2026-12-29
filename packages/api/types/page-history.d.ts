import type { Workspace } from "./common.js";
import type { User } from "./organisation.js";

/** Times are Unix milliseconds. A departed or hidden author is null. */
export interface PageRevision {
  timestamp: number;
  expiresAt: number;
  author: User | null;
}

export interface PageHistoryList {
  items: PageRevision[];
  /** Pass back as before. Absent on the last page. */
  nextBefore?: number;
}

export interface HistoryBlock {
  flavour: string;
  /** Plain text or title only, up to 4096 UTF-16 code units. */
  text: string;
  truncated: boolean;
  parentId: string | null;
  /** Zero-based sibling position. Null without a parent. */
  index: number | null;
}

export interface HistoryDifference {
  blockId: string;
  /** Relative to the older revision. A move with edits is "changed". */
  kind: "added" | "removed" | "changed" | "moved";
  previous: HistoryBlock | null;
  current: HistoryBlock | null;
}

export interface HistoryComparison {
  /** Time of the current version used for this comparison. */
  updatedAt: number;
  /** Changed blocks, sorted by block ID. */
  items: HistoryDifference[];
  total: number;
  /** Pass back as after. If stale, restart the comparison. */
  nextAfter?: string;
}

export interface RestoredRevision {
  status: "restored";
  /** Revision saved immediately before restoration. Use as a timestamp. */
  archivedAt: number;
  /** Time of the committed update. Other clients catch up through sync. */
  updatedAt: number;
}

/**
 * Check env.supports("page-history"). Requires history.read and members.read
 * on a connected cloud workspace and native permission to read note history.
 * Dates are Unix milliseconds. Pass the timestamp from list to select a
 * revision. Page sizes default to 20 with a maximum of 50.
 */
export interface PageHistory {
  /** Newest first. Skips expired revisions. */
  list(
    workspace: Workspace,
    docId: string,
    options?: { before?: number; limit?: number; signal?: AbortSignal },
  ): Promise<PageHistoryList>;
  /** Open the host's read-only preview. Settles when dismissed. */
  open(
    workspace: Workspace,
    docId: string,
    timestamp: number,
    options?: { signal?: AbortSignal },
  ): Promise<"closed">;
  /** Compare note blocks, including formatting and position. Does not
   * inspect separate extension records, attachments or comments. */
  compare(
    workspace: Workspace,
    docId: string,
    timestamp: number,
    options?: { after?: string; limit?: number; signal?: AbortSignal },
  ): Promise<HistoryComparison>;
  /** Also requires workspace.write and history.restore. Asks every time.
   * Reverts the note and its embedded records. Access stays the same.
   * Another restore, including undo, can return "limit" while the server
   * still holds large pending edits. The backup is available to read.
   * A lost reply after dispatch leaves the outcome unknown. Check the
   * note and its history before requesting a fresh confirmation. */
  requestRestore(
    workspace: Workspace,
    docId: string,
    timestamp: number,
    options?: { signal?: AbortSignal },
  ): Promise<"cancelled" | RestoredRevision>;
}
