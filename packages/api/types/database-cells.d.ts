import type { RichRun, RichStyle } from "./rich-text.js";

/** Native row metadata. Author IDs require members.read and can be absent. */
export interface DatabaseSystemFields {
  rowId: string;
  flavour: "affine:paragraph" | "affine:list";
  /** Native paragraph or list kind. */
  type: string | null;
  /** A to-do's completion flag, otherwise null. */
  checked: boolean | null;
  /** Milliseconds since the Unix epoch. */
  createdAt: number | null;
  updatedAt: number | null;
  createdBy: string | null;
  updatedBy: string | null;
}

type Address = { rowId: string; columnId: string };
type Current = Address & { version: string };

export type DatabaseCellValue =
  | { type: "link" | "text"; value: string }
  | { type: "number" | "date"; value: number | null }
  | { type: "progress"; value: number }
  | { type: "checkbox"; value: boolean }
  | { type: "select"; value: string | null }
  | { type: "multi-select"; value: string[] };

type Computed =
  | { type: "created-time"; value: number | null }
  | { type: "created-by"; value: string | null }
  | {
      type: "type";
      value: string | null;
      flavour: DatabaseSystemFields["flavour"];
      checked: boolean | null;
    };

export type DatabaseCellInfo =
  | (Address & { readonly: true; version: null } & Computed)
  | (Current & { readonly: false } & (
        | DatabaseCellValue
        | {
            type: "title" | "rich-text";
            value: string;
            runs: RichRun[];
            /** Locations of native reference, mention, formula or footnote spaces. */
            protectedOffsets: number[];
          }
      ));

export type DatabaseCellEdit = Current &
  (
    | ({ kind: "set" } & DatabaseCellValue)
    | { kind: "format"; offset: number; length: number; style: RichStyle }
    | {
        kind: "replace";
        offset: number;
        length: number;
        text: string;
        style?: RichStyle;
      }
  );

/** Check env.supports("database-cells"). All methods require notes.read. */
export interface DatabaseCells {
  /** Native column ID or title, created-time, created-by or type. */
  cellInfo(rowId: string, columnId: string): DatabaseCellInfo;
  /**
   * Inside a document transaction with workspace.write. Copy the version
   * from cellInfo. Ranges use UTF-16 offsets. Set options by ID.
   */
  editCell(change: DatabaseCellEdit): void;
  /** Read-only metadata, whether or not a view displays it. */
  systemFields(rowId: string): DatabaseSystemFields;
}
