import type { Block, Disposable } from "@hashieh-ext/api";

/** A block and the ID of its note. */
export type IndexedBlock = Block & { doc: string };

/**
 * What `ctx.plugins.exports("ir.abnoos.block-index")` returns to a plugin that
 * requires Block index. Every call throws while no workspace is open. Lists
 * hold 50 blocks unless you pass a limit, and cover the notes on this device.
 */
export type BlockIndex = {
  /** Pass the note if you know it. Otherwise this can scan the workspace. */
  get(id: string, doc?: string): Promise<IndexedBlock | undefined>;
  /** Every block of a note, or nothing if it cannot be read. */
  blocks(doc: string): Promise<Block[] | undefined>;
  /**
   * Up to seven blocks that contain the text, or the one that a pasted AFFiNE
   * link names. `exclude` is the ID of a block to leave out.
   */
  search(text: string, exclude?: string): Promise<IndexedBlock[]>;
  /** Every tag without its #, and how many blocks have it. */
  tags(): Promise<{ tag: string; blocks: number }[]>;
  tagged(tag: string, limit?: number, offset?: number): Promise<IndexedBlock[]>;
  /**
   * Blocks that link to this one. Pass its note to leave out links to a block
   * with the same ID in a copy of that note.
   */
  backlinks(
    id: string,
    limit?: number,
    offset?: number,
    doc?: string,
  ): Promise<IndexedBlock[]>;
  /** Called with the ID of a note after its blocks changed. */
  onDidChange(callback: (doc: string) => void): Disposable;
};
