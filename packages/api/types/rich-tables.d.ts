import type { Workspace } from "./common.js";
import type { RichRun, RichStyle, TextColor } from "./rich-text.js";

/** Only the editor's named fills are writable. An unrecognized stored fill is
 * "unknown" and stays in the note when another field changes. */
export type TableFill = TextColor | null | "unknown";

export interface TableRow {
  id: string;
  version: string;
  background: TableFill;
}

export interface TableColumn extends TableRow {
  /** A fixed width in pixels or null for automatic sizing. */
  width: number | null;
}

type Axis = "rows" | "columns";

export interface TablePage<A extends Axis = Axis> {
  axis: A;
  items: A extends "rows" ? TableRow[] : TableColumn[];
  nextCursor?: string;
}

export interface TableAddress {
  blockId: string;
  rowId: string;
  columnId: string;
}

export interface TableCell extends TableAddress {
  version: string;
  /** Resolved fill. A column's explicit background wins over the row. */
  background: TableFill;
  text: string;
  runs: RichRun[];
  /** A space at each of these UTF-16 offsets represents an inline object.
   * Neither its contents nor its destination are part of this read. */
  protectedOffsets: number[];
}

type CellRange = TableAddress & {
  version: string;
  /** UTF-16 offsets in the cell's text, on character boundaries. */
  offset: number;
  length: number;
};

export type TableChange =
  | (CellRange & { kind: "format"; style: RichStyle })
  | (CellRange & {
      kind: "replace";
      /** Use an empty string to remove text and a zero length to insert. */
      text: string;
      /** New text is plain unless a style is supplied. */
      style?: RichStyle;
    })
  | {
      kind: "row";
      blockId: string;
      rowId: string;
      version: string;
      background: TextColor | null;
    }
  | {
      kind: "column";
      blockId: string;
      columnId: string;
      version: string;
      /** Set at least one of background or width. Null resets that field. */
      background?: TextColor | null;
      /** A fixed width of 60 to 4096 pixels or null for automatic sizing. */
      width?: number | null;
    };

interface Options {
  signal?: AbortSignal;
}

/** Check env.supports("rich-tables"). Requires notes.read on a local or
 * connected, readable page. Use stable IDs from page(), even after reordering. */
export interface RichTables {
  /** Lists 50 rows or columns by default, up to 100. Restart on a stale cursor. */
  page<A extends Axis>(
    ws: Workspace,
    docId: string,
    input: { blockId: string; axis: A; cursor?: string; limit?: number },
    options?: Options,
  ): Promise<TablePage<A>>;
  /** Read just one rich cell, up to 65,536 UTF-16 units. */
  cell(
    ws: Workspace,
    docId: string,
    address: TableAddress,
    options?: Options,
  ): Promise<TableCell>;
  /** Requires workspace.write and edit rights. Copy the version of the row,
   * column or cell being changed. Changes are saved locally, then synced. */
  update(
    ws: Workspace,
    docId: string,
    change: TableChange,
    options?: Options,
  ): Promise<{ status: "updated" }>;
}

export {};
