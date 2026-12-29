import type { Disposable } from "./common.js";

/** A command already registered by this extension, with a direct handler. */
export interface DatabaseAction {
  command: string;
  target: "row" | "cell";
  /** Only offer this action on an editable target. Requires workspace.write. */
  write?: boolean;
}

/** A snapshot of the target the user chose from a native menu.
 * All IDs refer to the open database. A row target has no implicit column. */
export type DatabaseActionTarget = {
  workspaceId: string;
  docId: string;
  blockId: string;
  viewId: string;
  /** The row under the pointer or keyboard focus. */
  rowId: string;
  /** Includes rowId, even for a single cell. */
  selectedRowIds: string[];
  /** True when the editor, field, note role and extension permit a write. */
  writable: boolean;
} & ({ kind: "row" } | { kind: "cell"; columnId: string });

export interface DatabaseActions {
  /** Add a command to native table and board menus. Requires notes.read and
   * editor.observe. The first command argument is a DatabaseActionTarget. */
  registerDatabaseAction(action: DatabaseAction): Disposable;
}
