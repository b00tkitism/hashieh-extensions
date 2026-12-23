import type { Disposable, Workspace } from "./common.js";

/**
 * Daily notes. A journal is a note with a date: `docs.meta` reports it as
 * `journal`, and `docs.updateMeta` can set or remove it. Trashed journals and
 * journals that the account may not read are left out. Available with
 * `env.supports("journals")`.
 *
 * Dates are calendar days as "YYYY-MM-DD", without a time zone. For today use
 * the local date of the device.
 */
export interface Journals {
  /**
   * The journals of one day, the one that the app opens first. There can be
   * several, for example when two devices made one while offline. It is what
   * this device knows now; `ensure` waits until the lists are loaded.
   */
  get(ws: Workspace, date: string): string[];
  /** The day of a journal. Undefined for other notes. */
  date(ws: Workspace, docId: string): string | undefined;
  /** All days with a journal, oldest first, for example for a calendar.
   * `from` and `to` are included. */
  list(
    ws: Workspace,
    range?: { from?: string; to?: string },
  ): { date: string; docIds: string[] }[];
  /**
   * The journal of the day, the first one of `get`. If there is none, make it as the app does, with
   * the journal or page template of the workspace. It resolves when the
   * template is in the note, so it is safe to write into it, and when the note
   * is stored on this device. Calls for one day give one note.
   *
   * Needs `workspace.write`; making a note also needs the right to create
   * notes. Rejects with "permission_denied" if the day's journal exists and
   * this account may not read it. It is not undone by Undo.
   */
  ensure(
    ws: Workspace,
    date: string,
    options?: { signal?: AbortSignal },
  ): Promise<string>;
  /** A journal was added, removed, trashed or got another date. It ends when
   * the workspace closes. */
  onDidChange(ws: Workspace, fn: () => void): Disposable;
}

export interface Folder {
  id: string;
  kind: "folder";
  name: string;
  /** In the order in which the app shows them. */
  entries: FolderEntry[];
}
export interface FolderLink {
  /** Of this entry, for `move` and `remove`. */
  id: string;
  kind: "doc" | "tag" | "collection";
  /** The note, tag or collection that the entry leads to. */
  targetId: string;
}
export type FolderEntry = Folder | FolderLink;
/** Put an entry before or after another one of the same folder. Without
 * either it goes to the end. */
export interface FolderPosition {
  before?: string;
  after?: string;
}

/**
 * The folders of the sidebar, shared by everyone in the workspace. A note can
 * be in several. Removing an entry or a folder never removes a note. Available
 * with `env.supports("folders")`.
 *
 * Changes need `workspace.write` and the right to organize the workspace. They
 * are not undone by Undo. Devices that change folders while offline are merged
 * entry by entry; two moves can then put two folders into each other, and
 * neither is listed until one is moved by hand.
 */
export interface Folders {
  /** The folders at the top. Trashed notes and removed tags and collections
   * are left out; a restored note is back in its folders. */
  tree(ws: Workspace): Promise<Folder[]>;
  /** Without `parentId`, or with null, at the top. Gives the folder's ID. */
  create(
    ws: Workspace,
    folder: { name: string; parentId?: string | null } & FolderPosition,
  ): Promise<string>;
  rename(ws: Workspace, folderId: string, name: string): Promise<void>;
  /**
   * Move a folder or a link. Without `parentId` it stays in its folder; null is
   * the top, which only folders can be. Moving a folder into itself or below
   * rejects with "invalid".
   */
  move(
    ws: Workspace,
    entryId: string,
    to: { parentId?: string | null } & FolderPosition,
  ): Promise<void>;
  /** Gives the ID of the entry. A note that is in the folder already stays
   * where it is. */
  addDoc(
    ws: Workspace,
    folderId: string,
    docId: string,
    position?: FolderPosition,
  ): Promise<string>;
  removeDoc(ws: Workspace, folderId: string, docId: string): Promise<void>;
  /** Remove a link or a folder. A folder that lists anything needs
   * `recursive`, and rejects with "conflict" without it. */
  remove(
    ws: Workspace,
    entryId: string,
    options?: { recursive?: boolean },
  ): Promise<void>;
  /** `tree` would give something else. It ends when the workspace closes. */
  onDidChange(ws: Workspace, fn: () => void): Disposable;
}

export interface Collection {
  id: string;
  name: string;
  /** The notes that were picked by hand. `docs` gives all members. */
  docIds: string[];
  /** Whether filter rules add notes as well. */
  filtered: boolean;
}

/**
 * The saved collections of a workspace: notes picked by hand, and notes that
 * match filter rules made in the app. Rules cannot be read or written here.
 * Available with `env.supports("collections")`.
 *
 * Changes need `workspace.write` and the right to organize the workspace. They
 * are not undone by Undo. The app stores one collection as one value, so of two
 * devices that change the same one at once only one change may remain.
 */
export interface Collections {
  list(ws: Workspace): Promise<Collection[]>;
  /** The members now, as the app shows them: without trashed notes and empty
   * journals. */
  docs(
    ws: Workspace,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<string[]>;
  /** Calls `fn` with the members soon after, and again when they change, also
   * because a note or a rule changed. An unknown `id` goes to `onError`. It
   * ends when the workspace closes. */
  watch(
    ws: Workspace,
    id: string,
    fn: (docIds: string[]) => void,
    onError?: (error: Error) => void,
  ): Disposable;
  create(
    ws: Workspace,
    collection: { name: string; docIds?: string[] },
  ): Promise<string>;
  rename(ws: Workspace, id: string, name: string): Promise<void>;
  /** Pick a note by hand. */
  addDoc(ws: Workspace, id: string, docId: string): Promise<void>;
  /** Only from the picked notes. A rule can still match it. */
  removeDoc(ws: Workspace, id: string, docId: string): Promise<void>;
  /** The notes stay. */
  remove(ws: Workspace, id: string): Promise<void>;
  /** `list` would give something else. Membership by rules is what `watch` is
   * for. It ends when the workspace closes. */
  onDidChange(ws: Workspace, fn: () => void): Disposable;
}

/** Somebody with an account. It never holds an email address. */
export interface User {
  /** Of the account. The same on every device and in every workspace of one
   * server, so it is safe to store, for example as the assignee of a task. */
  id: string;
  name: string;
  avatarUrl?: string;
}

/**
 * Who uses the app. Needs no capability, and the installation dialog says so.
 * Available with `env.supports("current-user")`.
 *
 * The same ID is in `Peer.userId`. What other clients report, such as peers, is
 * their own claim and no proof of identity.
 */
export interface CurrentUser {
  /** Undefined in a local workspace, while nobody is signed in and while no
   * workspace is open. */
  current(): User | undefined;
  /** Also after a switch to another workspace, if it changes the answer. */
  onDidChange(fn: (user: User | undefined) => void): Disposable;
}

export interface MemberOptions {
  /** Part of a name, in any case. Addresses are not searched. */
  query?: string;
  /** From 1 to 1000. The default is 100. */
  limit?: number;
  signal?: AbortSignal;
}

/** Where a comment is marked in its note. */
export interface CommentAnchor {
  blockId: string;
  /** Of the marked text. Neither is set for a whole block or element. */
  start?: number;
  length?: number;
  /** An element on the canvas; `blockId` is then the canvas. */
  elementId?: string;
}
export interface CommentReply {
  id: string;
  author: User;
  /** In milliseconds, like Date.now(). */
  createdAt: number;
  updatedAt: number;
  /** As plain text. Mentions and links show as a space. */
  text: string;
  /** The IDs of mentioned users. */
  mentions: string[];
}
export interface NoteComment extends CommentReply {
  resolved: boolean;
  /** The text that was marked when the comment was made. */
  quote?: string;
  /** Empty if nothing was marked, or the marked content is gone. */
  anchors: CommentAnchor[];
  replies: CommentReply[];
}
export interface NewComment {
  /** 1 to 10,000 signs. Lines become paragraphs. */
  text: string;
  /** Mark this block: the range in its text, or all of it. */
  blockId?: string;
  start?: number;
  length?: number;
}

/**
 * The comments of AFFiNE, as everyone sees them in the comment panel. They are
 * kept on the server, so they need a connection and reject with "offline"
 * without one. Local workspaces and published pages reject with "unavailable".
 * The server decides what the account may do and rejects with
 * "permission_denied". Available with `env.supports("comments")`.
 *
 * `list` and `watch` need `comments.read`; the others need `comments.write`.
 * Comments written here notify nobody by mention.
 *
 * The marks are part of the note. If the note is not on this device yet, the
 * calls that have to find them reject with "not_downloaded" and change
 * nothing: `list`, `create` with a `blockId`, and `resolve` and `remove` of a
 * comment. `docs.get` with `requireContent` waits for the note.
 */
export interface Comments {
  list(
    ws: Workspace,
    docId: string,
    options?: { signal?: AbortSignal },
  ): Promise<NoteComment[]>;
  /**
   * Calls `fn` with all comments of the note, and again when they or their
   * marks change. A failed request goes to `onError`, and the next change tries
   * again. If the server stops sending changes, `onError` hears it once and the
   * watch asks again after a while. It ends when the workspace closes.
   */
  watch(
    ws: Workspace,
    docId: string,
    fn: (comments: NoteComment[]) => void,
    onError?: (error: Error) => void,
  ): Disposable;
  /**
   * Marking a block changes the note, so it also needs the right to edit it.
   * The mark is not undone by Undo. It stays on the same words if the text
   * changes while the server answers. If they or the block are removed
   * meanwhile, the comment is made and marks nothing. Aborting after the request
   * was sent does not take the comment back.
   */
  create(
    ws: Workspace,
    docId: string,
    comment: NewComment,
    options?: { signal?: AbortSignal },
  ): Promise<NoteComment>;
  reply(
    ws: Workspace,
    docId: string,
    commentId: string,
    text: string,
    options?: { signal?: AbortSignal },
  ): Promise<CommentReply>;
  /** `resolved` is true by default; false opens it again. */
  resolve(
    ws: Workspace,
    docId: string,
    commentId: string,
    resolved?: boolean,
    options?: { signal?: AbortSignal },
  ): Promise<void>;
  /** Change the words of a comment or a reply. Its attachments stay. */
  update(
    ws: Workspace,
    docId: string,
    id: string,
    text: string,
    options?: { signal?: AbortSignal },
  ): Promise<void>;
  /** Remove a reply, or a comment with its replies. */
  remove(
    ws: Workspace,
    docId: string,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<void>;
}
