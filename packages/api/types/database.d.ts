import type { Change } from "./changes.js";
import type { Disposable, Json } from "./common.js";

/**
 * The type of a column, and what its cells hold:
 *
 * - "rich-text", "link": string. Formatting is not read.
 * - "number": number or null. "progress": number from 0 to 100.
 * - "checkbox": boolean.
 * - "date": milliseconds since 1970, or null.
 * - "select": the ID of an option, or null. "multi-select": a list of IDs.
 *   A name also works for writing.
 * - "image": the key of a file, or null.
 *
 * AFFiNE has more that a plugin can read only: "title", the text of the row,
 * which `setCell` can write, "created-time" and "created-by". Cells of a type
 * that this host does not know are read as they are stored.
 */
export type DatabaseColumnType =
  | "rich-text"
  | "link"
  | "number"
  | "progress"
  | "checkbox"
  | "date"
  | "select"
  | "multi-select"
  | "image";
export type DatabaseColor =
  | "red"
  | "magenta"
  | "orange"
  | "yellow"
  | "green"
  | "teal"
  | "blue"
  | "purple"
  | "grey";
/** A name, or an option with an ID that cells refer to. */
export type NewDatabaseOption =
  | string
  | { id?: string; name: string; color?: DatabaseColor };
export interface NewDatabaseColumn {
  /** Chosen by the host if missing. */
  id?: string;
  name: string;
  type: DatabaseColumnType | "created-time";
  /** For "select" and "multi-select". */
  options?: NewDatabaseOption[];
  /** For "number". */
  format?:
    | "number"
    | "numberWithCommas"
    | "percent"
    | "currencyYen"
    | "currencyINR"
    | "currencyCNY"
    | "currencyUSD"
    | "currencyEUR"
    | "currencyGBP";
  /** Digits after the decimal point, for "number". */
  decimal?: number;
}
export type NewDatabaseView =
  | { type: "table"; name?: string }
  | {
      type: "kanban";
      name?: string;
      /**
       * The ID of a "select", "multi-select", "checkbox", "rich-text", "number"
       * or "date" column.
       */
      groupBy: string;
    };
/**
 * Rows and `groupBy` name columns by ID or by name. A row takes its text from
 * `title`. Without `views` there is a table.
 */
export interface NewDatabase {
  title?: string;
  columns?: NewDatabaseColumn[];
  rows?: Record<string, Json>[];
  views?: NewDatabaseView[];
}
export interface DatabaseColumn {
  id: string;
  name: string;
  /** A DatabaseColumnType, or another one from AFFiNE or a plugin. */
  type: string;
  /** For "select" and "multi-select". Old notes can have other colors. */
  options?: { id: string; name: string; color: string }[];
  /** Other settings of the column, as stored. */
  data: Record<string, Json>;
}
export interface DatabaseRow {
  /** Also the ID of its block, which can have blocks below it. */
  id: string;
  title: string;
  /** By column ID, with a value for every column. */
  cells: Record<string, Json>;
}
export interface DatabaseView {
  id: string;
  name: string;
  /** "table", "kanban" or another one. */
  type: string;
  /** The ID of a column. */
  groupBy?: string;
}
/**
 * One database block. Read at any time, and write inside of
 * `DocHandle.transact` or `docs.edit`. Edits of different cells, by whomever,
 * are all kept. Of two concurrent values for one cell one wins, except for text
 * columns, which merge. A value of the wrong type throws "invalid", and an
 * unknown row or column "not_found", before anything is written.
 */
export interface Database {
  readonly id: string;
  readonly title: string;
  setTitle(title: string): void;
  /** Without a stored title column, one with the ID "title" comes first. */
  columns(): DatabaseColumn[];
  /** In the stored order. Views can filter and sort them. */
  rows(): DatabaseRow[];
  row(id: string): DatabaseRow | undefined;
  views(): DatabaseView[];
  cell(row: string, column: string): Json;
  /** With `expected`, throws "stale" if the cell has another value now. */
  setCell(row: string, column: string, value: Json, expected?: Json): void;
  /** Cells by column ID. Returns the ID of the row. */
  insertRow(cells?: Record<string, Json>, before?: string): string;
  /** To the end without `before`. */
  moveRow(row: string, before?: string): void;
  /** Also deletes the blocks below the row. */
  deleteRow(row: string): void;
  /** Returns the ID of the column. */
  addColumn(column: NewDatabaseColumn, before?: string): string;
  /**
   * `options` replaces the list. An option with a known ID, or without one but
   * with a known name, stays the same option. Another `type` converts the
   * cells, as far as their text makes sense there, and adds missing options.
   */
  updateColumn(
    id: string,
    patch: Partial<Omit<NewDatabaseColumn, "id">>,
  ): void;
  deleteColumn(id: string): void;
  addView(view: NewDatabaseView, before?: string): string;
  /** The last one cannot be deleted. */
  deleteView(id: string): void;
  /** Changes of the title, columns, cells, views and rows of this database. */
  onDidChange(callback: (event: Change) => void): Disposable;
}
