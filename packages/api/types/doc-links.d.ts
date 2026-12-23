import type { Workspace } from "./common.js";

/** Where `docs.open` shows a note. */
export interface OpenTarget {
  /** Scroll to this block and mark it. */
  blockId?: string;
  /**
   * - "active", the default: in place of what the user sees.
   * - "beside": in the split view of the desktop app, and a new tab in browsers.
   * - "new-tab": browsers block it unless the user just clicked.
   *
   * On mobile every note opens in place.
   */
  at?: "active" | "beside" | "new-tab";
  /** The default is the mode that the note has, see `DocMeta.mode`. */
  mode?: "page" | "edgeless";
}

export interface DocLink {
  workspace: string;
  doc: string;
  /** Several blocks can be marked. */
  blocks: string[];
  /** Elements of the canvas, such as shapes. */
  elements: string[];
  mode?: "page" | "edgeless";
}

/** Available with `env.supports("doc-links")`. */
export interface DocLinks {
  /**
   * The address of a note, or of a block or canvas element in it, as "Copy
   * link" makes it. For a cloud workspace it is on its server, so other members
   * can open it on any device. A local workspace exists only on this device, and
   * so does the link. It says nothing about who may read the note.
   */
  link(
    ws: Workspace,
    target: {
      doc: string;
      block?: string;
      element?: string;
      mode?: "page" | "edgeless";
    },
  ): string;
  /**
   * What a link to a note names, also one without a server, or in another
   * workspace. Undefined for anything else, such as other sites, a list of
   * notes or plain text. The note need not exist, and the text may be from
   * anyone: compare `workspace` before you use it.
   */
  parseLink(url: string): DocLink | undefined;
}
