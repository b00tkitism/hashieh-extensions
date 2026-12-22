import type { Block } from "./blocks.js";
import type { Workspace } from "./common.js";
import type { DocHandle } from "./docs.js";

export type ScanResult =
  | { id: string; status: "ready"; blocks: Block[] }
  | { id: string; status: "missing" | "changed" }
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
   * all snapshots for that document. */
  readBlocks(
    ws: Workspace,
    id: string,
    ids?: string[],
    options?: { textRuns?: boolean },
  ): Promise<Block[] | undefined>;
  get(ws: Workspace, id: string): Promise<DocHandle>;
}
