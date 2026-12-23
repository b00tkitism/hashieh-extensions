import type { TransactOptions } from "./changes.js";
import type { Workspace } from "./common.js";
import type { DocHandle } from "./docs.js";

export interface EditOptions extends TransactOptions {
  /** Stops waiting. Once the edit is made, it no longer has an effect. */
  signal?: AbortSignal;
}

/** An edit that `docs.edit` has made. */
export interface NoteEdit {
  /** False if the callback left the note as it was. */
  readonly changed: boolean;
  /**
   * Take the edit back, as a new edit, also if the note is closed or the user
   * has gone on in it. What others added elsewhere stays, also new blocks beside
   * those that go. Rejects with "stale" and changes nothing if a value that the
   * edit wrote is different now, for example because someone typed in the same
   * paragraph. Does nothing the second time. Works until the plugin stops.
   */
  undo(): Promise<void>;
}

/** Available with `env.supports("doc-edits")`. */
export interface DocEdits {
  /**
   * Change a note, whether it is open or not, without showing it. This is the
   * best way to change notes in the background: it loads the note, runs the
   * callback in `DocHandle.transact`, waits until this device has stored the
   * result, and lets the note go. A callback that throws changes nothing.
   *
   * ```js
   * await ctx.docs.edit(ws, id, (doc) => {
   *   const note = doc.blocks().find((b) => b.flavour === "affine:note");
   *   doc.insertBlock(note.id, {
   *     flavour: "affine:list",
   *     props: { type: "todo" },
   *     text: "Call back",
   *   });
   * });
   * ```
   *
   * The handle ends with the callback, so do not keep it. If the note is open in
   * the editor, the edit is also a step in its Undo history, as `undo` says. For
   * a closed note, `NoteEdit.undo` is the only way back: offer it to the user.
   *
   * Edits of several notes are independent. One can fail when others are stored,
   * so keep the results if you want to take all of them back.
   *
   * Rejects as `docs.get` and `DocHandle.transact` do: "not_found",
   * "not_downloaded", "permission_denied" or "read_only". With "timeout", the
   * edit is made, but the device has not stored it within 30 seconds.
   */
  edit(
    ws: Workspace,
    id: string,
    fn: (doc: DocHandle) => void,
    options?: EditOptions,
  ): Promise<NoteEdit>;
}
