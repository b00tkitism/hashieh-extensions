import type { Workspace } from "./common.js";
import type { RecordQuery, RecordPage } from "./record-query.js";

/** A stable locator scoped to one workspace, type and extension. Keep as an
 * opaque string. It grants no permissions and carries no filter details. */
export type RecordViewLink = string;
export interface RecordViewDefinition {
  name: string;
  visibility: "private" | "shared";
  layout: "table" | "list" | "board" | "cards";
  /** Selected field keys in display order. */
  columns: readonly string[];
  /** A board requires groupBy. Continuations belong to open(), never to storage. */
  query: Omit<RecordQuery, "first" | "snapshot" | "after" | "groupFirst" | "groupAfter">;
  /** One private default per owner and one shared default per type. */
  default: boolean;
}
export interface SavedRecordView {
  link: RecordViewLink;
  version: string;
  definition: RecordViewDefinition;
}
export type RecordViewDraft = { definition: RecordViewDefinition } & (
  | { link?: never; expected?: never }
  | { link: RecordViewLink; expected: string }
);

export interface RecordViews {
  list(
    workspace: Workspace,
    type: string,
    options?: { signal?: AbortSignal },
  ): Promise<SavedRecordView[]>;
  get(
    workspace: Workspace,
    link: RecordViewLink,
    options?: { signal?: AbortSignal },
  ): Promise<SavedRecordView>;
  /** Include the last view's version as expected on every continuation. */
  open(
    workspace: Workspace,
    link: RecordViewLink,
    options?: Pick<RecordQuery, "first" | "after" | "snapshot" | "groupFirst" | "groupAfter"> & {
      expected?: string;
      signal?: AbortSignal;
    },
  ): Promise<{ view: SavedRecordView; page: RecordPage }>;
  save(
    workspace: Workspace,
    type: string,
    draft: RecordViewDraft,
    options?: { signal?: AbortSignal },
  ): Promise<SavedRecordView | "cancelled">;
  remove(
    workspace: Workspace,
    view: SavedRecordView,
    options?: { signal?: AbortSignal },
  ): Promise<"removed" | "cancelled">;
}
