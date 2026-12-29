import type { Workspace } from "./common.js";

export interface AnchorText {
  kind: "text";
  blockId: string;
  /** UTF-16 offsets into a native block's main text. Length must be positive. */
  offset: number;
  length: number;
}

export interface AnchorBlock {
  kind: "block";
  blockId: string;
}

export interface AnchorRegion {
  kind: "region";
  elementId: string;
  /** Inside the native unrotated element box, in canvas coordinates. */
  bounds: { x: number; y: number; w: number; h: number };
}

export type AnchorTarget = AnchorBlock | AnchorText | AnchorRegion;
export type AnchorResolution =
  | { status: "attached" | "moved"; blockId: string; target: AnchorTarget }
  | { status: "ambiguous"; candidates: string[] }
  | { status: "deleted" };

export interface AnchorOptions {
  signal?: AbortSignal;
  /** Supply a new UUID if you want to check the outcome after interruption. */
  id?: string;
  /** For text targets only. Checked in memory and never stored in the anchor. */
  expectedText?: string;
}

export interface AnchorLookup {
  signal?: AbortSignal;
  /** Restrict lookup to one native carrier, e.g. after duplication. */
  blockId?: string;
}

/** Feature persistent-anchors. Requires notes.read and storage. Creation and
 * removal additionally need workspace.write and native document update access. */
export interface PersistentAnchors {
  create(
    workspace: Workspace,
    docId: string,
    target: AnchorTarget,
    options?: AnchorOptions,
  ): Promise<string>;
  resolve(
    workspace: Workspace,
    docId: string,
    id: string,
    options?: AnchorLookup,
  ): Promise<AnchorResolution>;
  remove(
    workspace: Workspace,
    docId: string,
    id: string,
    options?: AnchorLookup,
  ): Promise<boolean>;
}
