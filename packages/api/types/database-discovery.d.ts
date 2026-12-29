import type { Workspace } from "./common.js";
import type { DatabaseFilterGroup } from "./database-settings.js";

/** A currently readable native database, verified against the live note. */
export interface DiscoveredDatabase {
  docId: string;
  blockId: string;
  docTitle: string;
  title: string;
}

export interface DiscoveredColumn {
  id: string;
  name: string;
  type: string;
  /** Text omits formatting. Use cellInfo for runs and protected offsets. */
  projection: "value" | "text" | "unsupported";
  options?: { id: string; name: string }[];
}

export interface DiscoveredSchema {
  blockId: string;
  title: string;
  columns: DiscoveredColumn[];
  views: { id: string; name: string; type: string }[];
}

export interface DiscoveredRow {
  rowId: string;
  /** Projected values keyed by column ID. Selection fields use option IDs. */
  values: Record<string, string | number | boolean | string[] | null>;
}

interface Page {
  cursor?: string;
  limit?: number;
  signal?: AbortSignal;
}

/** Feature database-discovery. Requires notes.read and current note access. */
export interface DatabaseDiscovery {
  /** Up to 16 live results per page. A partial index sets complete to false. */
  find(
    ws: Workspace,
    options?: Page & { docId?: string },
  ): Promise<{
    items: DiscoveredDatabase[];
    complete: boolean;
    cursor?: string;
  }>;
  schema(
    ws: Workspace,
    docId: string,
    blockId: string,
    options?: { signal?: AbortSignal },
  ): Promise<DiscoveredSchema>;
  /** Query this database in stored row order. Defaults to the title column.
   * If a page has a cursor, continue even when it contains no matches. */
  queryRows(
    ws: Workspace,
    docId: string,
    blockId: string,
    options?: Page & {
      columnIds?: string[];
      filter?: DatabaseFilterGroup;
    },
  ): Promise<{ items: DiscoveredRow[]; cursor?: string }>;
}
