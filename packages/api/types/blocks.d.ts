import type { Json } from "./common.js";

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
  props: Record<string, Json>;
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
  /** Structural edits use the active document's native editor. Call inside transact. */
  insertBlock(parent: string, block: NewBlock, before?: string): string;
  updateBlock(id: string, patch: NonNullable<NewBlock["props"]>): void;
  moveBlock(id: string, parent: string, before?: string): void;
  deleteBlock(id: string, options?: { recursive?: boolean }): void;
}
