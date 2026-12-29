import type { Workspace } from "./common.js";
import type { InlineFormat, RichRun } from "./rich-text.js";

/** Each native item occupies a single space in the paragraph's plain text. */
export type InlineValue =
  | { kind: "formula"; latex: string }
  | {
      kind: "reference"; pageId: string; blockId?: string;
      mode?: "page" | "edgeless"; title?: string;
    }
  | {
      kind: "footnote"; label: string;
      reference:
        | { type: "doc"; docId: string }
        | { type: "url"; url: string }
        /** File attached to the same note. Its name comes from the attachment. */
        | { type: "attachment"; blobId: string };
    };

export interface InlinePosition {
  /** UTF-16 position, as in DocHandle.textRuns. */
  offset: number;
  object:
    | InlineValue
    | { kind: "mention"; mention: { member: string; notification?: string } }
    | { kind: "unavailable" };
}

export interface InlineState {
  blockId: string;
  /** Expires on a change to this text, session or read permission. */
  version: string;
  text: string;
  objects: InlinePosition[];
  /** Requires rich-formatting. Consecutive runs include unformatted text. */
  runs: RichRun[];
}

export interface InlineChange {
  blockId: string;
  version: string;
  offset: number;
  object: InlineValue;
}

interface InlineOptions { signal?: AbortSignal }

/** Check env.supports("inline-objects"). Use ctx.mentions to add a user
 * mention or change its recipient. Direct writes cannot notify a member. */
export interface InlineObjects {
  /** Reads a single paragraph or list item. Requires notes.read, and
   * members.read to see mention fields. Restricted targets are unavailable. */
  get(
    ws: Workspace, docId: string, blockId: string, options?: InlineOptions,
  ): Promise<InlineState>;
  /** Check env.supports("rich-formatting"). Requires notes.read and
   * workspace.write. Edit one nonempty range of text outside inline objects.
   * Holds on to every mark outside the requested style fields. */
  format(
    ws: Workspace, docId: string, change: InlineFormat, options?: InlineOptions,
  ): Promise<{ status: "formatted"; blockId: string; offset: number; length: number }>;
  /** Requires notes.read, workspace.write and the user's approval. A website
   * footnote also needs embeds.external. Refresh the version after saving. */
  requestInsert(
    ws: Workspace, docId: string, change: InlineChange, options?: InlineOptions,
  ): Promise<{ status: "inserted"; blockId: string; offset: number } | { status: "cancelled" }>;
  /** Change an existing object of the same kind at the exact position.
   * Preserves all other attributes. Subject to the same approval as insertion. */
  requestUpdate(
    ws: Workspace, docId: string, change: InlineChange, options?: InlineOptions,
  ): Promise<{ status: "updated"; blockId: string; offset: number } | { status: "cancelled" }>;
}
