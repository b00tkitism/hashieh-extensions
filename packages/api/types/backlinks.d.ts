import type { Workspace } from "./common.js";

export interface BacklinkRef {
  docId: string;
  blockId: string;
}
export interface Backlink extends BacklinkRef {
  /** Title of the referencing note. */
  title: string;
  /** Plain text or database name, up to 512 UTF-16 units. Can be empty. */
  preview: string;
  mode: "page" | "edgeless";
  kind: "row" | "cell" | "card" | "embed" | "link";
  databaseId?: string;
}
export interface BacklinkPage {
  /** One entry per referencing block. Links within the target are omitted. */
  items: Backlink[];
  /** Continue at the next visible block in the same index. */
  nextAfter?: string;
  /** False when the local index could be incomplete. */
  complete: boolean;
}
/** Requires notes.read and env.supports("note-backlinks"). */
export interface NoteBacklinks {
  /** Read the device index. Battery saver can use server hints. */
  page(
    ws: Workspace, targetId: string,
    options?: { after?: string; limit?: number; signal?: AbortSignal },
  ): Promise<BacklinkPage>;
  /** Verify the current reference before navigating. A removed link is stale. */
  open(
    ws: Workspace, targetId: string, link: BacklinkRef,
    options?: { signal?: AbortSignal },
  ): Promise<void>;
  /** Native grouped previews with refresh, navigation and dismissal. */
  show(
    ws: Workspace, targetId: string, options?: { signal?: AbortSignal },
  ): Promise<"opened" | "cancelled">;
}
