import type { DocAccess, DocWriteAccess } from "./access.js";
import type { DocBlocks } from "./blocks.js";
import type { CanvasImage } from "./canvas.js";
import type { DocChanges, DocsChanges } from "./changes.js";
import type { Disposable, Workspace } from "./common.js";
import type { DocCustomBlocks } from "./custom-blocks.js";
import type { DocDelivery } from "./delivery.js";
import type { DocMetadata } from "./doc-metadata.js";
import type { DocReads } from "./doc-reads.js";
import type { Presence } from "./presence.js";
import type { DocReferences } from "./search.js";
import type { DocRecords } from "./storage.js";

export interface Docs
  extends DocAccess, DocMetadata, DocReads, DocReferences, DocsChanges {
  /** The note in the active editor. Undefined if there is none, or if this
   * account may not read it. Waits as `get` does. */
  current(options?: { signal?: AbortSignal }): Promise<DocHandle | undefined>;
  /**
   * Show a note, at this block if you pass one. This closes the settings, the
   * command palette and a preview. Behind any other dialog the note opens
   * unseen. On a published page it leads to that published note, like a link.
   */
  open(ws: Workspace, id: string, blockId?: string): void;
  onDidChangeActive(fn: (ws: Workspace | undefined) => void): Disposable;
}
export interface Workspaces {
  readonly current?: Workspace;
  list(): Workspace[];
  onDidOpen(fn: (ws: Workspace) => void): Disposable;
  onDidClose(fn: (ws: Workspace) => void): Disposable;
}
/** One loaded document. Acquire it from docs.current() or docs.get(). */
export interface DocHandle
  extends
    DocBlocks,
    DocCustomBlocks,
    DocChanges,
    DocRecords,
    DocDelivery,
    DocWriteAccess {
  id: string;
  /** Detached native image metadata. Undefined for missing or invalid geometry. */
  image(id: string): Omit<CanvasImage, "size"> | undefined;
  presence: Presence;
}
