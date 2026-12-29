import type { Workspace } from "./common.js";

export type BlockTurnType =
  | "text"
  | "quote"
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "h5"
  | "h6"
  | "bulleted"
  | "numbered"
  | "todo";

interface BlockActionRef {
  blockId: string;
  /** Single use. Read again after an edit, rejection or cancellation. */
  version: string;
}

export type BlockActionRequest = BlockActionRef &
  (
    | { action: "turn-into"; type: BlockTurnType }
    | { action: "duplicate" | "fold" | "unfold" | "indent" | "outdent" }
    | {
        action: "move-to-note";
        /** A different writable note in this workspace. The user must approve. */
        destination: string;
      }
  );

export type BlockActionKind = BlockActionRequest["action"];

export interface BlockActionState extends BlockActionRef {
  /** Currently available actions in the active page. Empty in read-only mode. */
  actions: BlockActionKind[];
  /** Allowed targets for turn-into. */
  types: BlockTurnType[];
}

export type BlockActionResult =
  | { status: "cancelled" }
  | {
      /**
       * "copied" means that a destination copy was saved but the host
       * could not safely remove the source. Check both notes before retrying.
       */
      status: "applied" | "copied";
      docId: string;
      /** Resulting root block. */
      blockId: string;
      /** Source and resulting IDs for the root and every copied descendant. */
      ids: { from: string; to: string }[];
    };

/** Requires env.supports("native-block-actions") and notes.read. */
export interface BlockActions {
  /** Read the actions for a rendered native block in the active page editor. */
  get(
    ws: Workspace,
    docId: string,
    blockId: string,
    options?: { signal?: AbortSignal },
  ): Promise<BlockActionState>;
  /**
   * Requires workspace.write and current edit access. A move appends to the
   * other page and saves the copy before removing the source. The two notes
   * have independent undo histories. Check both notes after interruption.
   */
  request(
    ws: Workspace,
    docId: string,
    input: BlockActionRequest,
    options?: { signal?: AbortSignal },
  ): Promise<BlockActionResult>;
}
