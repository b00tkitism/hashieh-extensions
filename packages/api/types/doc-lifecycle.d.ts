import type { NewBlock } from "./blocks.js";
import type { Json, Workspace } from "./common.js";

/** A block with the blocks below it. Only paragraphs and lists can have any. */
export type NewNoteBlock = NewBlock & { children?: NewNoteBlock[] };

export interface NewDoc {
  title?: string;
  /** The content. A note without any starts with an empty line. */
  blocks?: NewNoteBlock[];
  /** IDs from `tags`. */
  tags?: string[];
  /** Values by the ID of the property, see `PropertyDefinition`. */
  properties?: Record<string, Json>;
  favorite?: boolean;
  /** The default is what the user chose for new notes. */
  mode?: "page" | "edgeless";
  /** Make this the journal of a day, such as "2026-12-31". AFFiNE does not check
   * whether that day has one. */
  journal?: string;
  template?: boolean;
  /** Stops waiting. Once there is a note, it no longer has an effect. */
  signal?: AbortSignal;
}

/**
 * Create, copy, trash and restore notes. Each needs `workspace.write` and the
 * right of the account to do this, and works like the app's own command, with
 * its defaults and dates. `docs.onDidChange` reports them with this plugin as
 * the source. Available with `env.supports("doc-lifecycle")`.
 *
 * They reject with "permission_denied", "read_only" on a published page, and
 * "offline" if the server has never said whether this is allowed. In a local
 * workspace, and in a cloud workspace whose rights are known, creating works
 * offline.
 *
 * Plugins cannot delete a note for good. The user does that in Trash.
 */
export interface DocLifecycle {
  /**
   * Make a note without showing it, and give its ID. `docs.open` shows it.
   *
   * The whole note appears at once. This resolves when it is stored on this
   * device, even if the user opens another workspace meanwhile. An error means
   * that there is no note, except "timeout": this device has not confirmed the
   * note within 30 seconds, for example because its storage is full. Look for it
   * before you try again.
   */
  create(ws: Workspace, init?: NewDoc): Promise<string>;
  /**
   * Copy a note with its content, tags, properties and plugin records, and give
   * the ID of the copy. As in the app, the title gets a number, and the copy is
   * neither a journal nor a template. Rejects with "not_downloaded" if the note
   * is not on this device.
   */
  duplicate(ws: Workspace, id: string): Promise<string>;
  /** Move to Trash. Handles to the note end. `docs.list(ws, { trashed: true })`
   * finds it again. Some cloud workspaces need a connection for this. */
  trash(ws: Workspace, id: string): Promise<void>;
  /** Bring a note back from Trash. Does nothing if it is not there. */
  restore(ws: Workspace, id: string): Promise<void>;
}
