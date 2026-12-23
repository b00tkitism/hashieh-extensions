import type { Json } from "./common.js";
import type { BlockPosition, CustomBlock } from "./custom-blocks.js";

export type TextStyle = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  link?: string | null;
};
export type NewBlock = { text?: string } & (
  | {
      flavour: "affine:paragraph";
      props?: {
        type?: "text" | "quote" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      };
    }
  | {
      flavour: "affine:list";
      props?: {
        type?: "todo" | "bulleted" | "numbered" | "toggle";
        checked?: boolean;
      };
    }
  | { flavour: "affine:code"; props?: { language?: string } }
);
export interface TextRun {
  insert: Json;
  attributes?: Record<string, Json>;
}
export interface Block {
  id: string;
  flavour: string;
  text: string;
  /** Present when the read requested textRuns. */
  textRuns?: TextRun[];
  children: string[];
  /** The stored fields. After a rename, those of your own blocks still have the
   * old names and types, so read `custom` for them. */
  props: Record<string, Json>;
  /** This plugin's `DocHandle.records(id).entries()`. Present when the read
   * requested records, and empty without any. */
  records?: Record<string, Json>;
  /** This plugin's shared texts that are not empty, by key. Present with
   * `records`, on hosts with `env.supports("shared-text")`. */
  texts?: Record<string, string>;
  /**
   * What `DocHandle.customBlock(id)` returns, with the fields that this plugin
   * registered. Missing for other blocks, and if the stored fields do not match
   * the spec. Available with `env.supports("doc-reads")`.
   */
  custom?: CustomBlock;
}
/**
 * The style of new text, such as bold, a link or a plugin's inline mark.
 *
 * - "none", the default: plain text.
 * - "left": like the character before it, as if the user typed there.
 * - "replaced": like the first character it replaces, or "left" if it replaces
 *   nothing.
 *
 * Mentions, formulas and footnotes are never copied.
 */
export type InheritStyle = "none" | "left" | "replaced";
export interface TextEdit {
  id: string;
  start: number;
  expected: string;
  replacement: string;
  inherit?: InheritStyle;
}
/** Native blocks and text of one document. */
export interface DocBlocks {
  blocks(): Block[];
  block(id: string): Block | undefined;
  /**
   * Change the text to this value. Only the part that differs is replaced, in
   * the style of what it replaces, so other people's concurrent edits elsewhere
   * in the block and all other formatting survive. Two people who replace the
   * same part at the same time still get both versions. For several small edits
   * use `applyTextEdits`.
   */
  setText(block: string, text: string): void;
  textRuns(block: string): TextRun[];
  replaceText(
    block: string,
    start: number,
    length: number,
    text: string,
    options?: { inherit?: InheritStyle },
  ): void;
  /** Inside transact. All offsets refer to the original text. */
  applyTextEdits(edits: TextEdit[]): void;
  formatText(
    block: string,
    start: number,
    length: number,
    style: TextStyle,
  ): void;
  parent(id: string): string | undefined;
  /**
   * Call this and the methods below inside transact. With
   * `env.supports("doc-edits")` they also work while the note is not open.
   * Older hosts throw "unavailable" then.
   */
  insertBlock(parent: string, block: NewBlock, before?: string): string;
  updateBlock(id: string, patch: NonNullable<NewBlock["props"]>): void;
  /**
   * Moves a native block, or a custom one of this plugin, with everything in
   * it. Lines that the user indented below a custom block stay where they are,
   * unless it has `children`.
   */
  moveBlock(id: string, parent: string, before?: string): void;
  moveBlock(id: string, to: BlockPosition): void;
  /**
   * Deletes a native block, or a custom one of this plugin. Lines that the user
   * indented below a custom block without `children` stay. A block with blocks in it needs
   * `recursive`. With `expected`, a custom block from customBlock(), it throws
   * `stale` if the block changed since.
   */
  deleteBlock(
    id: string,
    options?: { recursive?: boolean; expected?: CustomBlock },
  ): void;
}
