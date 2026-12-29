import type { TextStyle } from "./blocks.js";
import type { Disposable, Workspace } from "./common.js";
import type { FilterOperator } from "./doc-metadata.js";
import type { PluginError } from "./errors.js";

/** Unavailable choices never carry a restricted template ID. */
export type TemplateSelection =
  | { status: "set"; id: string }
  | { status: "none" | "unavailable" };

export interface TemplateDefaults {
  /** Opaque for this account, workspace and session. Read again after reload. */
  version: string;
  page: TemplateSelection;
  journal: TemplateSelection;
  /** Automatically use the selected page template when creating a page. */
  enabled: boolean;
}

export interface TemplateDefaultsPatch {
  /** Omit to keep the current choice. Use null to clear a selection. */
  page?: string | null;
  /** A journal without its own template uses the enabled page template. */
  journal?: string | null;
  enabled?: boolean;
}

/** Check env.supports("template-application") or "template-defaults" first. */
export interface Templates {
  /**
   * Create a fresh, untitled note from a readable, active template. Copies
   * native contents and properties, without its template flag, journal date,
   * tags or personal favorite. Returns the new ID once saved on this device.
   * Each call creates a new note. Requires notes.read and workspace.write.
   */
  apply(ws: Workspace, id: string, options?: { signal?: AbortSignal }): Promise<string>;
  /** Personal settings in this workspace. Requires templates.read and notes.read. */
  defaults(ws: Workspace, options?: { signal?: AbortSignal }): Promise<TemplateDefaults>;
  /** Ask the user before changing their defaults. Additionally requires templates.manage. */
  requestDefaults(
    ws: Workspace,
    expected: Pick<TemplateDefaults, "version">,
    changes: TemplateDefaultsPatch,
    options?: { signal?: AbortSignal },
  ): Promise<TemplateDefaults | "cancelled">;
}

/** One target in the app's personal favorites. */
export interface FavoriteTarget {
  kind: "doc" | "tag" | "folder" | "collection";
  targetId: string;
}

export interface FavoriteEntry extends FavoriteTarget {
  /** Opaque position revision. Read again after reload or switching devices. */
  version: string;
}

export type FavoritePosition = (
  | { before: FavoriteEntry; after?: never }
  | { after: FavoriteEntry; before?: never }
) & { signal?: AbortSignal };

export interface FavoritePage {
  items: FavoriteEntry[];
  nextAfter?: FavoriteEntry;
}

/**
 * Check env.supports("ordered-favorites"). All methods need notes.read.
 * Changes also need favorites.write. Personal edits work with read-only
 * targets. Local workspaces work offline. In cloud workspaces, connect and
 * finish sync first. An edit waits for this device to save it.
 */
export interface Favorites {
  /** Native order, omitting inaccessible or missing targets. Limit 1–100, default 50. */
  page(
    ws: Workspace,
    options?: { after?: FavoriteEntry; limit?: number; signal?: AbortSignal },
  ): Promise<FavoritePage>;
  /** Default to the front. An existing item retains its position.
   * Passing an entry with a revision only succeeds if it is still current. */
  add(
    ws: Workspace,
    target: FavoriteTarget | FavoriteEntry,
    options?: FavoritePosition | { signal?: AbortSignal; before?: never; after?: never },
  ): Promise<FavoriteEntry>;
  /** Pass the returned entry for both item and neighbor. A stale revision refuses the move. */
  move(
    ws: Workspace,
    entry: FavoriteEntry,
    position: FavoritePosition,
  ): Promise<FavoriteEntry>;
  /** Detach only the personal favorite. The target stays in the workspace. */
  remove(
    ws: Workspace,
    entry: FavoriteEntry,
    options?: { signal?: AbortSignal },
  ): Promise<"removed" | "absent">;
}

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
  /**
   * Link a note, tag or collection. Returns the entry ID. Idempotent for a
   * target already in this folder. Cloud writes require a fresh permission
   * check. Available with env.supports("folder-links").
   */
  addLink(
    ws: Workspace,
    folderId: string,
    target: Pick<FolderLink, "kind" | "targetId">,
    options?: FolderPosition & { signal?: AbortSignal },
  ): Promise<string>;
  /** Detach this link. Rejects with "stale" for a new parent or target. */
  removeLink(
    ws: Workspace,
    folderId: string,
    link: FolderLink,
    options?: { signal?: AbortSignal },
  ): Promise<"removed" | "absent">;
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

/** A condition using a native property ID or a system key. All conditions
 * must match. Comma-separated IDs and ISO calendar dates follow native syntax. */
export type CollectionFilter = (
  | { type: "property"; key: string }
  | { type: "system"; key:
      | "tags" | "title" | "favorite" | "shared" | "docPrimaryMode"
      | "createdAt" | "updatedAt" | "createdBy" | "updatedBy" | "template"
      | "edgelessTheme" | "pageWidth" | "journal" | "integrationType"
    }
) & { method: FilterOperator; value?: string };

export interface CollectionRules {
  id: string;
  /** A revision of just the rules in this open workspace. */
  version: string;
  filters: CollectionFilter[];
}

export interface CollectionPreview {
  /** Authorized non-trashed note IDs including manual selections. */
  items: string[];
  nextAfter?: string;
}

/**
 * The saved collections of a workspace contain notes picked by hand and notes
 * that match filter rules. Use env.supports("collections") for the basic list
 * and env.supports("collection-rules") for rules, preview and updateRules.
 * Changes need workspace.write and the right to organize the workspace.
 * They are outside the editor's undo history.
 */
export interface Collections {
  /** Read the native expression. All three rule methods need notes.read.
   * Member filters also need members.read and public status needs links.read. */
  rules(
    ws: Workspace,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<CollectionRules>;
  /** Preview a draft without saving. Limit 1–100, default 50. */
  preview(
    ws: Workspace,
    id: string,
    filters: CollectionFilter[],
    options?: { after?: string; limit?: number; signal?: AbortSignal },
  ): Promise<CollectionPreview>;
  /** Replace the expression if the current revision matches. Pass [] to
   * keep only the manually included notes. Requires workspace.write. */
  updateRules(
    ws: Workspace,
    expected: Pick<CollectionRules, "id" | "version">,
    filters: CollectionFilter[],
    options?: { signal?: AbortSignal },
  ): Promise<CollectionRules>;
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
export type CommentSpan =
  | { kind: "text"; text: string; style?: TextStyle }
  | {
      kind: "reference";
      docId: string;
      title?: string;
      mode?: "page" | "edgeless";
      blockIds?: string[];
      elementIds?: string[];
      commentId?: string;
    }
  /** Preserve an existing mention when editing. A new one needs consent. */
  | { kind: "mention"; memberId: string };

export interface RichComment {
  /** An empty array within the list represents a blank paragraph. */
  paragraphs: CommentSpan[][];
}
export type CommentText = string | RichComment;

export interface CommentReply {
  id: string;
  kind: "comment" | "reply";
  /** The root comment's ID, also on replies. */
  threadId: string;
  /** The complete flag is false if the native editor contains unsupported formatting, an embed
   * or a larger body than can be represented safely. */
  body: RichComment & { complete: boolean };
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
export interface CommentEntry extends CommentReply {
  mode: "page" | "edgeless";
  resolved: boolean;
  quote?: string;
}
export interface CommentPage {
  items: CommentEntry[];
  nextAfter?: string;
}
export interface CommentChange {
  type: "created" | "replied" | "edited" | "removed" | "resolved" | "reopened";
  id: string;
  threadId: string;
}
export interface NewComment {
  /** 1 to 10,000 characters, up to 512 paragraphs and 1,024 spans. */
  text: CommentText;
  /** Up to 32 non-overlapping selections instead of the fields below. */
  anchors?: CommentAnchor[];
  /** A canvas element. Supply the surface block ID as blockId. */
  elementId?: string;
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
 * Reading, watching and opening need `comments.read`. Writing needs
 * `comments.write`. Versioned edits need both. Creating marks also requires
 * `workspace.write`. Check `env.supports("comment-details")` for rich content,
 * multiple anchors, change descriptions, paging, opening and versioned edits.
 * Comments written here notify nobody by mention.
 *
 * The marks are part of the note. If the note is not on this device yet, the
 * calls that have to find them reject with "not_downloaded" and change
 * nothing: `list`, `create` with a `blockId`, and `resolve` and `remove` of a
 * comment. `docs.get` with `requireContent` waits for the note.
 */
export interface Comments {
  /** Roots in creation order, or one thread's replies if threadId is given.
   * The default is 20 and the maximum is 50. No note download needed. */
  page(
    ws: Workspace,
    docId: string,
    options?: { threadId?: string; after?: string; limit?: number; signal?: AbortSignal },
  ): Promise<CommentPage>;
  /** Include the thread's current anchors in the downloaded note. */
  get(
    ws: Workspace,
    docId: string,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<CommentEntry & { anchors: CommentAnchor[] }>;
  /** Open a comment or a reply in the native thread on web or desktop.
   * A reply uses its parent thread's mode. Escape dismisses the highlight.
   * Mobile views without a comment panel reject with unavailable. */
  open(
    ws: Workspace,
    docId: string,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<{ threadId: string }>;
  /** Replace the body if updatedAt still matches. Attachments and the quote
   * stay. Rejects stale edits and unsupported native formatting. */
  edit(
    ws: Workspace,
    docId: string,
    id: string,
    expectedUpdatedAt: number,
    text: CommentText,
    options?: { signal?: AbortSignal },
  ): Promise<{ updatedAt: number }>;
  list(
    ws: Workspace,
    docId: string,
    options?: { signal?: AbortSignal },
  ): Promise<NoteComment[]>;
  /**
   * Calls `fn` with all comments of the note, and again when they or their
   * marks change. Changes describe differences from the previous callback.
   * The first change list is empty. A failed request goes to `onError`, and the next change tries
   * again. If the server stops sending changes, `onError` hears it once and the
   * watch asks again after a while. It ends when the workspace closes, the
   * account changes, permission is withdrawn or the extension stops. A list
   * larger than 100 server pages reports "limit". Use page() for larger notes.
   */
  watch(
    ws: Workspace,
    docId: string,
    fn: (comments: NoteComment[], changes: CommentChange[]) => void,
    onError?: (error: PluginError) => void,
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
    text: CommentText,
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
  /** Change plain text only. Use edit for formatted content and to check
   * the version the user saw. Attachments stay. */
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
