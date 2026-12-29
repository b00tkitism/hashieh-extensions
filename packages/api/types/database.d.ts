import type { Change } from "./changes.js";
import type { Disposable, Json } from "./common.js";
import type { DatabaseCells } from "./database-cells.js";
import type { DatabaseChanges } from "./database-changes.js";
import type { SavedDatabaseViews } from "./database-settings.js";
import type { Mount } from "./mount.js";

/**
 * The type of a column, and what its cells hold:
 *
 * - "rich-text", "link": string. Formatting is not read.
 * - "number": number or null. "progress": number from 0 to 100.
 * - "checkbox": boolean.
 * - "date": milliseconds since 1970, or null.
 * - "select": the ID of an option, or null. "multi-select": a list of IDs.
 *   A name also works for writing. Deleted options are left out.
 * - "image": the key of a file, or null. The file is in use while its key
 *   stands in the cell. Nothing else has to hold it.
 *
 * AFFiNE has more that a plugin can read only: "title", the text of the row,
 * which `setCell` can write, "created-time" and "created-by". Cells of a type
 * that this host does not know are read as they are stored.
 *
 * A type that this plugin registered works too, see `DatabaseColumnSpec`.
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
/** The type of a column or view of a plugin: `ext:<plugin ID>:<name>`. */
export type DatabaseExtensionType = `ext:${string}:${string}`;
/** A name, or an option with an ID that cells refer to. */
export type NewDatabaseOption =
  | string
  | { id?: string; name: string; color?: DatabaseColor };
export interface NewDatabaseColumn {
  /** Chosen by the host if missing. */
  id?: string;
  name: string;
  type: DatabaseColumnType | "created-time" | DatabaseExtensionType;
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
  /** Registered by this plugin. */
  | { type: DatabaseExtensionType; name?: string }
  | {
      type: "kanban";
      name?: string;
      /**
       * The ID of a "select", "multi-select" or "checkbox" column.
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
export interface Database extends SavedDatabaseViews, DatabaseCells, DatabaseChanges {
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
   * A column with text or of a type of this plugin keeps every text, also one
   * that means nothing there. "select" and "multi-select" have the same options,
   * and "select" keeps the first one of a cell that still exists.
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
/** What the view of one cell gets. */
export interface DatabaseCellProps<T extends Json = Json> {
  docId: string;
  blockId: string;
  rowId: string;
  columnId: string;
  /** null if `text` means nothing to `fromText`. */
  value: T | null;
  /** The stored text, which anyone can edit without the plugin. */
  text: string;
  readonly: boolean;
  /**
   * Writes the value as one step for Undo. Throws "read_only", the
   * errors of a missing "workspace.write", and "invalid" for a value that its
   * text does not give back.
   */
  setValue(value: T): void;
  /** Ends the editing of the cell. */
  close(): void;
}
/**
 * A type of column. The cells are stored as text, which clients without the
 * plugin show and edit in a text column, and which has the same history,
 * search, export and copies as other text. There, the column keeps its type
 * until the user gives it another one.
 *
 * Filters, sorting and groups use that text, with the conditions of a text
 * column. For an order that makes sense, write numbers with a fixed number of
 * digits, and dates as "2026-01-31". Of two concurrent values for one cell one
 * wins.
 *
 * ```ts
 * host.registerDatabaseColumn<number>({
 *   type: "ext:org.example.stars:rating",
 *   name: "Rating",
 *   defaultValue: 0,
 *   toText: String,
 *   fromText: (text) => (/^[0-5]$/.test(text) ? Number(text) : undefined),
 *   mountCell(el, props) {
 *     const update = ({ value, text }: typeof props) => {
 *       el.textContent = value === null ? text : "★".repeat(value);
 *     };
 *     update(props);
 *     return { update, dispose: () => el.replaceChildren() };
 *   },
 * });
 * ```
 */
export interface DatabaseColumnSpec<T extends Json = Json> {
  /** `ext:<plugin ID>:<name>`. Keep it, since notes name it. */
  type: DatabaseExtensionType;
  /** For the menus in which the user picks a type. */
  name: string;
  /** The path of an icon of 24 by 24, as in `d` of an SVG path. */
  icon?: string;
  /** The value of an empty cell. Stored as an empty text. */
  defaultValue: T;
  /** Not blank. `fromText` has to give the same value for it. */
  toText(value: T): string;
  /**
   * The value of any text, also of one that a user typed or that another
   * column had. Return undefined if it means nothing. Then the text stays, and
   * `Database.cell` gives null.
   */
  fromText(text: string): T | undefined;
  mountCell: Mount<DatabaseCellProps<T>>;
  /**
   * Shown while the user edits the cell. Call `setValue` for each change, or
   * once and then `close`. Without it, the user edits the text in a field.
   */
  mountEditor?: Mount<DatabaseCellProps<T>>;
}
/** What a view of a database gets. */
export interface DatabaseViewProps {
  docId: string;
  blockId: string;
  viewId: string;
  /** As the user filtered, sorted and searched them. */
  rows: DatabaseRow[];
  /** Those that the user did not hide, in the order of this view. */
  columns: DatabaseColumn[];
  readonly: boolean;
  /**
   * Edits the database as one step for Undo, with the errors of
   * `DocHandle.transact`. `edit` has to be synchronous.
   */
  transact<T>(edit: (database: Database) => T): T;
  /** Opens a row at the side or in a window, as in a table. */
  openRow(id: string): void;
}
/**
 * A type of view. The app shows the title, the tabs and the filter, sort and
 * search tools above it. The user adds it from the menu of the tabs.
 *
 * Clients without the plugin show a table with the same filter and sorting,
 * and keep the type unless the user picks another one there.
 */
export interface DatabaseViewSpec {
  /** `ext:<plugin ID>:<name>`. Keep it, since notes name it. */
  type: DatabaseExtensionType;
  name: string;
  /** The path of an icon of 24 by 24, as in `d` of an SVG path. */
  icon?: string;
  /**
   * With `update`, a change of the data keeps the view with its focus and
   * scroll position. On a phone, `el` is narrow: do not set a fixed width.
   */
  mount: Mount<DatabaseViewProps>;
}
