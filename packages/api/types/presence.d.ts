import type { Disposable, Json } from "./common.js";

export type PresenceRole = "editor" | "viewer";
/**
 * Somebody who has joined, as their own device describes them. The server
 * passes this on without checking it, so any member can claim any name, ID,
 * role or data. Check `data` before you use it, show it as text, and never
 * decide by it who may do something.
 */
export interface Peer {
  /** Of one open note in one tab. It changes when the tab reloads. */
  id: string;
  name: string;
  /** The same in all tabs and devices of an account. Older clients and people
   * without an account have none. */
  userId?: string;
  /** Always http or https. */
  avatarUrl?: string;
  /** A CSS color: that of this person's caret in the note, or else always the
   * same one for the same person. */
  color: string;
  role: PresenceRole;
  /** Your own account in another tab or on another device. This tab is never
   * listed. */
  self: boolean;
  /** What they gave to `update`. Empty if it is larger than 8 KiB. */
  data: Record<string, Json>;
}
export interface PresenceUpdate {
  peers: Peer[];
  /**
   * Who vanished without leaving, for example because their connection broke.
   * It can take 30 seconds to notice. They can still have changes that nobody
   * else has. An entry goes away when they return, also after a reload, and
   * when you call `forget`. `since` is in milliseconds, like Date.now().
   */
  disconnected: { id: string; name: string; userId?: string; since: number }[];
}
export interface PresenceWatch extends Disposable {
  /**
   * Aborts once, when this ends. The reason is a PresenceEnd. Losing the focus,
   * for example to the other pane of a split view, does not end it.
   */
  readonly signal: AbortSignal;
  /** Stop listing somebody in `disconnected`, for example when you no longer
   * want to wait. The callback follows. */
  forget(id: string): void;
}
/**
 * - `replaced`: this plugin joined the same block again.
 * - `permission`: the account may no longer edit the note or, for a viewer and
 *   for `watch`, no longer read it. An editor can join again as a viewer.
 * - `navigated`: no editor shows the note any more.
 * - `removed`: the block or the note is gone.
 * - `disposed`: you disposed it, or the plugin stopped.
 */
export type PresenceEnd =
  | "replaced"
  | "permission"
  | "navigated"
  | "removed"
  | "disposed";
export interface PresenceSession extends PresenceWatch {
  /** False as soon as the session has ended. */
  readonly active: boolean;
  /**
   * Replace your data, for example with the position of the pointer. Call it as
   * often as you like: others get about 30 updates per second at most, and
   * always the last one. More than 8 KiB of JSON throws the code "limit". After
   * the end this throws "closed".
   *
   * `blockId`, `session` and names that start with `__affine` belong to the
   * host, and do not reach others.
   */
  update(data: Record<string, Json>): void;
}
export interface JoinOptions {
  /** "viewer" is for people who only look. It needs no right to edit the note,
   * but the plugin still needs `workspace.write`. The default is "editor",
   * which throws "read_only" in a note that this account cannot edit. */
  role?: PresenceRole;
}
/**
 * Who is at a block right now. Nothing of this is saved. It works in every
 * editor on screen that shows the note, and throws "unavailable" without one.
 *
 * Callbacks first run right after the call returns, and then only when
 * something in `peers` or `disconnected` has changed. The update is a copy.
 */
export interface Presence {
  peers(blockId: string): Peer[];
  /** Follow the others without being listed. Needs no capability, only the
   * right to read. Published pages show nobody. */
  watch(
    blockId: string,
    callback: (event: PresenceUpdate) => void,
  ): PresenceWatch;
  /**
   * Appear to the others until you dispose the session. A plugin has one per
   * block and can be at several blocks. The host keeps it alive, also in a
   * hidden tab, and leaves when the page closes.
   */
  join(
    blockId: string,
    callback: (event: PresenceUpdate) => void,
    options?: JoinOptions,
  ): PresenceSession;
}
