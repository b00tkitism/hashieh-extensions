import type { Disposable, Workspace } from "./common.js";

/** How `DocHandle.transact` appears in the Undo history of an open note. */
export interface TransactOptions {
  /**
   * - "step", the default: a step of its own. What the user types before and
   *   after stays separate.
   * - "merge": continues the previous step if that was the last one, came from
   *   this plugin and had the same `mergeKey`, however long ago. Use it for one
   *   gesture that is saved many times, such as a slider or a pen stroke.
   * - "none": no step, and Redo stays available. Use it for background writes
   *   such as a status, a timestamp or a sync. If the user later undoes the
   *   creation of a block, its records from such writes go with the block and
   *   return with Redo.
   */
  undo?: "step" | "merge" | "none";
  mergeKey?: string;
}

/**
 * Who made a change.
 *
 * - "user": the user of this device, by typing or with a command of the app.
 *   This includes AI edits that the user confirmed.
 * - "undo", "redo": Undo or Redo on this device, whoever made the change that
 *   it reverts.
 * - "plugin": `DocHandle.transact` on this device. See `origin` and `self`.
 * - "remote": another device or person. In an open note, this also covers other
 *   tabs of this browser and the first load of its content.
 * - "unknown": the app cannot tell, for example for a note that is closed here
 *   and was changed in another tab.
 */
export type ChangeSource =
  | "user"
  | "undo"
  | "redo"
  | "plugin"
  | "remote"
  | "unknown";

/**
 * What a change is about. Only "content" can name blocks.
 *
 * - "content": blocks, their text or plugin records. If all three lists are
 *   empty, read the whole note again. That is always so for a closed note.
 * - "created", "deleted": the note is new in this workspace, or gone for good.
 * - "trashed", "restored": moved to Trash or back. Handles from before end.
 * - "replaced": another document took over the ID. Handles from before end.
 * - "metadata": a new title in the note list, or other tags. The blocks are the
 *   same. Read the title with `docs.title`. While a workspace is still loading,
 *   its existing notes arrive with this kind too, not with "created".
 * - "access": this account may or may no longer read the note.
 */
export type ChangeKind =
  | "content"
  | "created"
  | "trashed"
  | "restored"
  | "deleted"
  | "replaced"
  | "metadata"
  | "access";

/**
 * A block that was made from another one. Records of all plugins are copied to
 * `to` before the event. Use this to renew IDs or references inside your own
 * records.
 */
export interface Transfer {
  /**
   * The original. It can be gone, in another note, or from another app or an
   * archive, and then no block here ever had this ID.
   */
  from?: string;
  to: string;
  /**
   * - "convert": `to` takes the place of `from`, for example after "Turn into",
   *   which gives the block a new ID, or after two blocks were joined.
   * - "paste": from the clipboard, or rebuilt by an editor command.
   * - "duplicate": a copy by the app: "Duplicate", a copied note, a template, or
   *   blocks dragged to another note.
   * - "import": from an archive or file.
   */
  reason: "convert" | "paste" | "duplicate" | "import";
  /** The note that `from` belongs to, if it is not this one. */
  fromDoc?: string;
}

/**
 * One change to one note. Each listener gets its own copy.
 *
 * To react to what the user types, act only if `source` is "user". Reacting to
 * "undo" would redo what the user just undid, and reacting to "remote" would
 * let every open device make the same edit.
 */
export interface Change {
  docId: string;
  added: string[];
  /** Includes blocks whose records changed, those of other plugins too. */
  changed: string[];
  removed: string[];
  kind: ChangeKind;
  source: ChangeSource;
  /** This plugin made the change on this device. */
  self: boolean;
  /** The ID of the plugin that made the change, if `source` is "plugin". */
  origin?: string;
  /**
   * Only on the device that made the copy. Each `to` is also in `added` or
   * `changed`. An import can report its blocks in several events.
   */
  transfers?: Transfer[];
}

export interface DocChanges {
  /**
   * Group writes into one transaction and, unless `undo` says otherwise, one
   * Undo step. The callback must be synchronous and cannot nest.
   *
   * All or nothing: if the callback throws, all its writes to text, records,
   * blocks and the canvas are reverted, Undo and Redo stay as they were, and the
   * error is rethrown. Values that only existed in a failed callback never reach
   * listeners or other devices. Added, removed or moved blocks and canvas
   * elements are the exception: they are put back right after, so listeners and
   * devices can see them come and go. To keep earlier writes after an error,
   * catch it inside the callback.
   *
   * A change listener may call this directly. Its writes are a transaction and
   * an Undo step of their own. If it throws there, blocks and canvas elements
   * are put back once all listeners have run. Listeners that keep answering
   * each other are stopped after 1000 rounds, and all listeners together can
   * start about 2000 transactions in answer to one change. After that, this
   * throws the code "limit". Write many values in one transaction.
   *
   * The user's caret and selection stay with the text around them. If a
   * listener writes in the paragraph the user is typing in, wait for a microtask
   * first (`queueMicrotask`), because the editor sets the caret after typing.
   */
  transact(fn: () => void, options?: TransactOptions): void;
  /** Ends when the note closes, moves to Trash or is replaced. */
  onDidChange(fn: (event: Change) => void): Disposable;
}

export interface DocsChanges {
  /**
   * Changes to every note of the workspace, open or closed, including notes
   * that nothing has read yet.
   */
  onDidChange(ws: Workspace, fn: (event: Change) => void): Disposable;
}
