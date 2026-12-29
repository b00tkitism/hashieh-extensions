import type { Disposable, Platform } from "./common.js";
import type { Capability } from "./manifest.js";
import type {
  NativeExportFormat,
  NativeExportResult,
  NativeTransferOptions,
} from "./native-transfer.js";

export type NoteAccessScope =
  | "current"
  | "selected"
  | "folder"
  | "collection"
  | "workspace";
export type NoteAccessAction = "read" | "write" | "export" | "share" | "manage";
export interface NoteAccessRequest {
  scope: NoteAccessScope;
  /** Include read. The other actions require their own manifest permissions. */
  actions: NoteAccessAction[];
  /** Aborting also ends access after the host has returned an approval. */
  signal?: AbortSignal;
}
export interface ApprovedNoteSummary {
  workspaceId: string;
  id: string;
  title: string;
}
export interface ApprovedNote extends ApprovedNoteSummary {
  /** Plain paragraphs, lists and code in page order. At most 128 Ki characters. */
  text: string;
  truncated: boolean;
  /** The latest read supplies the single-use token for append. */
  version: string;
}
export interface ApprovedNotePage {
  items: ApprovedNoteSummary[];
  /** Opaque continuation valid only for this approval. */
  next?: string;
}
export type ScopedRoleChange =
  | {
      action: "grant" | "change";
      userId: string;
      role: "reader" | "commenter" | "editor" | "manager";
    }
  | { action: "revoke"; userId: string };
type Call = { signal?: AbortSignal };

export interface ApprovedNotes {
  readonly workspaceId: string;
  readonly scope: NoteAccessScope;
  readonly actions: readonly NoteAccessAction[];
  /** Expiration time in milliseconds since the Unix epoch. */
  readonly expiresAt: number;
  readonly signal: AbortSignal;
  dispose(): void;
  /** Up to 50 authorized titles at a time. */
  list(
    options?: Call & { after?: string; limit?: number },
  ): Promise<ApprovedNotePage>;
  read(id: string, options?: Call): Promise<ApprovedNote>;
  /** Append one plain paragraph, up to 8192 UTF-16 code units. Saved locally. */
  append(
    id: string,
    options: Call & { version: string; text: string },
  ): Promise<{ status: "saved" }>;
  requestExport(
    id: string,
    options: NativeTransferOptions & { format: NativeExportFormat },
  ): Promise<NativeExportResult>;
  requestPublication(
    id: string,
    mode: "page" | "edgeless" | "revoke",
    options?: Call,
  ): Promise<"published" | "revoked" | "cancelled">;
  requestRole(
    id: string,
    change: ScopedRoleChange,
    options?: Call,
  ): Promise<"granted" | "changed" | "revoked" | "cancelled">;
}
export interface CrossWorkspaceRequest {
  /** Include a separately reviewed copy action into the current workspace. */
  copy?: boolean;
  signal?: AbortSignal;
}

export type CrossWorkspaceCopy =
  | { status: "cancelled" }
  | { status: "copied"; workspaceId: string; id: string; files: number };

export interface CrossWorkspaceNotes {
  /** ID of the approved source. This does not switch the active workspace. */
  readonly workspaceId: string;
  readonly destinationWorkspaceId: string;
  readonly canRequestCopy: boolean;
  readonly expiresAt: number;
  readonly signal: AbortSignal;
  dispose(): void;
  list(
    options?: Call & { after?: string; limit?: number },
  ): Promise<ApprovedNotePage>;
  read(id: string, options?: Call): Promise<Omit<ApprovedNote, "version">>;
  /** Copy one complete note under a fresh destination ID after a host review. */
  requestCopy(id: string, options?: Call): Promise<CrossWorkspaceCopy>;
}

export interface ScopedNotes {
  /** Ask the user to choose another workspace and up to 20 readable notes. */
  requestFromWorkspace(
    input?: CrossWorkspaceRequest,
  ): Promise<CrossWorkspaceNotes | null>;
  /** Returns null on dismissal. One live approval per extension and window. */
  request(input: NoteAccessRequest): Promise<ApprovedNotes | null>;
}

/** The entire activation context of a stable package requiring notes.scoped.
 * No general PluginContext, editor, dependency, command execution or storage
 * access. The renderer is still trusted code running in the app. */
export interface ScopedPluginContext {
  readonly plugin: { readonly id: string; readonly version: string };
  readonly signal: AbortSignal;
  readonly env: {
    readonly platform: Platform;
    supports(feature: string): boolean;
  };
  readonly commands: {
    register(command: string, handler: () => unknown): Disposable;
  };
  readonly permissions: { has(name: Capability): boolean };
  readonly scopedNotes: ScopedNotes;
}
