import type { Workspace } from "./common.js";
import type { RecordBulkChange } from "./record-bulk.js";
import type { RecordCommit } from "./record-commit.js";

export type RecordDraft = {
  token: string;
  createdAt: number;
  state: "pending" | "review" | "conflict" | "blocked" | "uncertain";
};
export interface RecordDrafts {
  /** Keep a proposed change on this device. Never submits automatically. */
  queue(
    ws: Workspace,
    change: RecordBulkChange,
    options?: { signal?: AbortSignal },
  ): Promise<RecordDraft>;
  /** Metadata only, including while offline. */
  list(
    ws: Workspace,
    options?: { signal?: AbortSignal },
  ): Promise<RecordDraft[]>;
  /** Reauthorize and read back a proposed edit after reconnecting. */
  recover(
    ws: Workspace,
    token: string,
    options?: { signal?: AbortSignal },
  ): Promise<RecordBulkChange>;
  /** Check again, review, then apply once. Repeating an uncertain attempt keeps its retry key. */
  submit(
    ws: Workspace,
    token: string,
    options?: { signal?: AbortSignal },
  ): Promise<RecordCommit | "cancelled">;
  /** A fresh device prompt is required even offline. */
  discard(
    ws: Workspace,
    token: string,
    options?: { signal?: AbortSignal },
  ): Promise<"discarded" | "cancelled">;
}
