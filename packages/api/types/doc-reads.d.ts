import type { Block } from "./blocks.js";
import type { Workspace } from "./common.js";
import type { DocHandle } from "./docs.js";

export type ScanResult =
  | { id: string; status: "ready"; blocks: Block[] }
  /** `denied`: the server refused this note to the account. Its data can still
   * be on the device, so do not treat it as deleted. */
  | { id: string; status: "missing" | "changed" | "denied" }
  | { id: string; status: "error"; message: string };
export interface DocReads {
  scan(
    ws: Workspace,
    options?: {
      ids?: string[];
      textRuns?: boolean;
      concurrency?: number;
      signal?: AbortSignal;
    },
  ): AsyncIterable<ScanResult>;
  /** Detached, local snapshots without opening a closed document. Missing or
   * incomplete local data returns undefined. Empty Change lists invalidate
   * all snapshots for that document. Rejects with `permission_denied` for a
   * note that the server refused to this account. */
  readBlocks(
    ws: Workspace,
    id: string,
    ids?: string[],
    options?: { textRuns?: boolean; signal?: AbortSignal },
  ): Promise<Block[] | undefined>;
  /**
   * Open a note for reading and, with `workspace.write`, for editing. Waits
   * until its content is on this device, so pass a signal if that can take
   * long. The right to write is awaited for at most 5 seconds. After that the
   * handle is read-only until `onDidChangeWritable` reports otherwise.
   */
  get(
    ws: Workspace,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<DocHandle>;
}
