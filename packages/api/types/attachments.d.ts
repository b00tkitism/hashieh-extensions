import type { Disposable, Workspace } from "./common.js";

export type AttachmentKind = "image" | "pdf" | "audio" | "video" | "file";

/** Metadata for one reachable native block. Does not include file contents,
 * internal keys, paths or preview URLs. */
export interface AttachmentInfo {
  workspaceId: string;
  docId: string;
  blockId: string;
  /** Opaque. Changes with the file, caption, containing note or access. */
  version: string;
  flavour: "affine:image" | "affine:attachment";
  kind: AttachmentKind;
  /** A native preview, an existing inline player or no viewer. */
  viewer: "image" | "pdf" | "inline" | "none";
  mode: "page" | "edgeless";
  name?: string;
  mime?: string;
  size?: number;
  caption?: string;
}

export interface AttachmentAction {
  /** Unique within this extension. */
  id: string;
  /** A localized plain-text label. */
  title: string;
  /** Omit to include all kinds. */
  kinds?: readonly AttachmentKind[];
  /** A user chose this action after the host checked access again. */
  run(info: AttachmentInfo, signal: AbortSignal): void | Promise<void>;
}

interface AttachmentOptions {
  signal?: AbortSignal;
  /** Supply a previous info.version when acting on a displayed result. */
  expectedVersion?: string;
}

/** Requires notes.read, access to the note and feature attachment-actions.
 * On cloud workspaces, connect to confirm access before each action. */
export interface Attachments {
  get(
    ws: Workspace,
    docId: string,
    blockId: string,
    options?: AttachmentOptions,
  ): Promise<AttachmentInfo>;
  /** Open the app's own image or PDF preview or reveal an existing inline
   * audio/video player. Throws unavailable for a file with no native viewer. */
  open(
    ws: Workspace,
    docId: string,
    blockId: string,
    options?: AttachmentOptions,
  ): Promise<AttachmentInfo>;
  /** Show the actual block or its containing Edgeless note. */
  reveal(
    ws: Workspace,
    docId: string,
    blockId: string,
    options?: AttachmentOptions,
  ): Promise<AttachmentInfo>;
  /** Offer an action in native media menus. No viewer is replaced. */
  registerAction(action: AttachmentAction): Disposable;
}
