import type { WorkspaceLifecycle } from "./workspace-lifecycle.js";
import type { WorkspaceLimits } from "./workspace-limits.js";
import type { WorkspaceProfiles } from "./workspace-profile.js";
import type { DocAccess, DocWriteAccess } from "./access.js";
import type { DocBlocks } from "./blocks.js";
import type { CanvasContent, CanvasImage } from "./canvas.js";
import type { DocChanges, DocsChanges } from "./changes.js";
import type { Disposable, Workspace, WorkspaceInfo } from "./common.js";
import type { DocConversion } from "./convert.js";
import type { DocCustomBlocks } from "./custom-blocks.js";
import type { DocDelivery } from "./delivery.js";
import type { DocEdits } from "./doc-edits.js";
import type { DocLifecycle } from "./doc-lifecycle.js";
import type { DocLinks, OpenTarget } from "./doc-links.js";
import type { DocMetadata } from "./doc-metadata.js";
import type { DocContent, DocReads } from "./doc-reads.js";
import type { Presence } from "./presence.js";
import type { DocReferences } from "./search.js";
import type { DocRecords, DocTexts } from "./storage.js";
import type { MemberOptions, User } from "./organisation.js";

export interface Docs
  extends
    DocAccess,
    DocConversion,
    DocEdits,
    DocLifecycle,
    DocLinks,
    DocMetadata,
    DocReads,
    DocReferences,
    DocsChanges {
  /** The note in the active editor. Undefined if there is none, or if this
   * account may not read it. Waits as `get` does, see also `DocHandle.ready`. */
  current(options?: { signal?: AbortSignal }): Promise<DocHandle | undefined>;
  /**
   * Show a note, at this block if you pass one. This closes the settings, the
   * command palette and a preview. Behind any other dialog the note opens
   * unseen. On a published page it leads to that published note, like a link.
   *
   * With `env.supports("doc-links")`, `target` can also be an object that says
   * where and how the note opens.
   */
  open(ws: Workspace, id: string, target?: string | OpenTarget): void;
  onDidChangeActive(fn: (ws: Workspace | undefined) => void): Disposable;
}
/**
 * The workspaces of this account. A plugin works in one at a time: only the
 * open one can be passed to `docs`, `search` or `storage`. With another one
 * they fail with "closed", because the app has not loaded its notes. Work for a
 * workspace therefore stops when the user leaves it; go on in `onDidOpen`.
 */
export interface Workspaces extends WorkspaceProfiles, WorkspaceLimits, WorkspaceLifecycle {
  /** The open workspace. */
  readonly current?: WorkspaceInfo;
  /** All of them, for example for a choice. Only one has `open`. */
  list(): WorkspaceInfo[];
  onDidOpen(fn: (ws: WorkspaceInfo) => void): Disposable;
  onDidClose(fn: (ws: Workspace) => void): Disposable;
  /**
   * What `list` gives has changed: a workspace was added, removed, renamed,
   * opened or closed, or `writable` is different. Available with
   * `env.supports("workspace-info")`.
   */
  onDidChange(fn: () => void): Disposable;
  /**
   * Who belongs to a workspace, without invitations that were not accepted.
   * Empty in a local workspace and on a published page. Needs `members.read`.
   * Rejects with "permission_denied" if the account may not see them, and with
   * "offline" without a connection. Available with
   * `env.supports("members")`.
   */
  members(ws: Workspace, options?: MemberOptions): Promise<User[]>;
}
/**
 * One loaded document. Acquire it from docs.current() or docs.get(), and
 * `dispose` it when you are done. For a single change, use `docs.edit`.
 */
export interface DocHandle
  extends
    DocBlocks,
    DocContent,
    DocCustomBlocks,
    DocChanges,
    DocRecords,
    DocTexts,
    DocDelivery,
    Disposable,
    DocWriteAccess {
  id: string;
  /**
   * The canvas of this document, with the same calls as a `Canvas` on screen:
   * `doc.canvas.insertElement(doc, …)` inside `doc.transact`. It works in Page
   * mode and for a document that nobody has open, and never changes the view.
   * Throws `unavailable` in a document without a canvas.
   */
  readonly canvas: CanvasContent;
  /** Detached native image metadata. Undefined for missing or invalid geometry. */
  image(id: string): Omit<CanvasImage, "size"> | undefined;
  presence: Presence;
}
