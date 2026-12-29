import type { Disposable, Workspace } from "./common.js";
import type { User } from "./organisation.js";

export type WorkspaceRole = "owner" | "admin" | "collaborator" | "external";

export type WorkspaceAction =
  | "read"
  | "readMembers"
  | "manageMembers"
  | "manageAdministrators"
  | "manageFiles"
  | "uploadFiles"
  | "useAI"
  | "createDoc"
  | "deleteWorkspace"
  | "readOrganization"
  | "manageBilling"
  | "preview"
  | "createProperties"
  | "deleteProperties"
  | "readProperties"
  | "updateProperties"
  | "readSettings"
  | "updateSettings"
  | "sync"
  | "transferOwnership";

export interface MemberRole extends User {
  role: WorkspaceRole;
}

/** The workspace switches after server defaults, independent of anyone's
 * plan, provider availability, individual permissions or extension grants. */
export interface WorkspacePolicy {
  publicSharing: boolean;
  ai: boolean;
  urlPreview: boolean;
}

/**
 * Current cloud workspace only. Check supports("workspace-policy") for policy
 * methods and supports("workspace-roles") for role methods.
 * No stored answers, offline fallback or implicit permission to perform an
 * action. The server checks rights for each request. Clear any displayed
 * data on access loss, workspace change or disposal.
 */
export interface AccessControl {
  /** Requires access.read and permission to read settings. Reads online. */
  policy(
    ws: Workspace,
    options?: { signal?: AbortSignal },
  ): Promise<WorkspacePolicy>;
  /** Invalidation only. Refresh even after reconnects or access changes.
   * The same disposal rules apply as for onDidChangeRoles. */
  onDidChangePolicy(ws: Workspace, fn: () => void): Disposable;
  /** Opens the owner's native workspace settings. Never changes a switch.
   * Requires access.read plus the current owner's settings permissions.
   * Resolves on opening. If settings are already open, rejects with busy. */
  openPolicySettings(
    ws: Workspace,
    options?: { signal?: AbortSignal },
  ): Promise<void>;
  /** Requires access.read. Only actions explicitly allowed by the server. */
  workspace(
    ws: Workspace,
    options?: { signal?: AbortSignal },
  ): Promise<{
    role: WorkspaceRole;
    allowed: WorkspaceAction[];
  }>;
  /**
   * Requires access.read, members.read and permission to see members.
   * One page of joined members. No email, invitation or total count.
   * Limit 1–100, default 50. Use nextOffset until it is absent.
   * Restart pagination when membership changes because offsets can shift.
   */
  members(
    ws: Workspace,
    options?: { offset?: number; limit?: number; signal?: AbortSignal },
  ): Promise<{ items: MemberRole[]; nextOffset?: number }>;
  /**
   * Same grants as members. Invalidation only, including after reconnects.
   * Read again to learn what changed. Stops on account or workspace change,
   * revocation, terminal connection failure or plugin disposal.
   */
  onDidChangeRoles(ws: Workspace, fn: () => void): Disposable;
}

/**
 * What the current account may do with a note.
 *
 * - `allowed`, `denied`: the last answer from the server in this session. After
 *   a removal from the workspace, notes are `denied` without asking first.
 * - `unknown`: the server has not answered yet, for example offline or for a
 *   note it does not have yet. Say so instead of reporting missing rights.
 */
export type Access = "allowed" | "denied" | "unknown";

/**
 * Plugins can read every note stored on this device, except those the server
 * refused to this account. For a refused note, `docs.get`, `docs.readBlocks`
 * and reads on a handle fail with `permission_denied`, `docs.scan` reports
 * `denied`, `docs.title` and `docs.current` give undefined, and `search.query`
 * leaves it out. When a note is refused or allowed again, `docs.onDidChange`
 * reports it with three empty lists, so read it again and drop what you kept.
 *
 * An answer older than a minute is checked again in the background when one of
 * these calls meets it. So right after someone grants access, the first call
 * can still fail, and after someone takes it away, the first call can still
 * succeed. Once the host hears that the user was removed from the workspace,
 * every note is refused, until the server says that this account can still read
 * it, for example because the note is public.
 *
 * Most of these calls use what is already known and never wait for a server,
 * so a scan can include a note whose rights nobody has looked up. Before
 * content leaves the device, ask with `canRead` or `access`.
 */
export interface DocAccess {
  /**
   * Ask what this account may do with a note. Without an answer in 5 seconds
   * this gives the last known one, so an earlier grant stands while offline.
   *
   * `write` is the right to the note. `DocHandle.canWrite` also needs the
   * `workspace.write` capability and an editor that accepts changes.
   *
   * Local workspaces allow everything. On a page shared by link, `read` is
   * `unknown` and `write` is `denied`. Rejects with `not_found` for a note
   * that does not exist or is in Trash.
   */
  access(
    ws: Workspace,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<{ read: Access; write: Access }>;
  /**
   * The strict form for content that leaves the device. True only if the
   * server confirms the right to read now, also for the owner of a workspace.
   * No answer in 5 seconds, a failure, a shared page, an unknown note and one
   * that the server does not have yet all give false. Local workspaces have no
   * server to ask and give true for every note.
   */
  canRead(
    ws: Workspace,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<boolean>;
}

export interface DocWriteAccess {
  /**
   * Whether `transact` works now. False without `workspace.write`, in a
   * read-only editor, and while the right to write is denied or unknown.
   *
   * Rights can change at any time. The host hears of a new workspace role at
   * once. Handles are then read-only until the server says what is left. It
   * also hears of changes to this one note while `onDidChangeWritable` is in
   * use and the account can read the note. Otherwise it asks again when you use
   * an answer older than a minute, so a change can be noticed one use late. The
   * server decides in the end.
   */
  readonly canWrite: boolean;
  /**
   * Fires with the new value when `canWrite` changes, for example after a
   * demotion, or when the server can be reached and confirms the right to
   * write. A handle opened offline recovers this way, so there is no need to
   * acquire it again. Ends without an event when the note closes.
   */
  onDidChangeWritable(fn: (writable: boolean) => void): Disposable;
}
