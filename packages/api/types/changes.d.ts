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
   *   return with Redo. It is also the best choice for data that you derive
   *   from the note, or Undo first takes back only that data.
   *
   * What a change listener writes directly in answer to Undo or Redo is always
   * "none", so that the user can still go back and forth. Later, for example
   * after a microtask, any other write is a new step and clears Redo.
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
 * - "plugin": `DocHandle.transact` on this device, or a method of `docs` or
 *   `tags` that changes notes. See `origin` and `self`.
 * - "remote": another device or person. In an open note, this also covers other
 *   tabs of this browser and the first load of its content.
 * - "unknown": the app cannot tell, for example for a note that is closed here
 *   and was changed in another tab. If the server keeps the list of notes, this
 *   covers every change to that list except notes that the user creates here: a
 *   note of a colleague, or one that goes to Trash, comes back or is deleted.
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
 * - "metadata": another title, tag, property, favorite or anything else in
 *   `DocMeta` except its dates and accounts. The blocks are the same. Read it
 *   with `docs.meta`. While a workspace is still loading, its existing notes
 *   arrive with this kind too, not with "created".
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
   * All or nothing: if the callback throws, the note is as if it had never run,
   * and the error is rethrown. This covers text, records, blocks, the canvas,
   * Undo and Redo. No listener and no other device learns of the attempt, and it
   * does not affect what others write at the same time. To keep earlier writes
   * after an error, catch it inside the callback.
   *
   * An edit that the app fails to carry out throws the code "unavailable". If it
   * was already half done, catching the error does not help: the whole callback
   * is undone, and this throws the same error at its end.
   *
   * A change listener may call this directly. Its writes are a transaction and
   * an Undo step of their own, except in answer to Undo or Redo. Listeners that
   * keep answering each other are stopped after 1000 rounds, and all listeners
   * together can start about 2000 transactions in answer to one change. After
   * that, this throws the code "limit". Write many values in one transaction.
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
