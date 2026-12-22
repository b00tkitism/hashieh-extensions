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
export interface TextEdit {
  id: string;
  start: number;
  expected: string;
  replacement: string;
}
/** Native blocks and text of one document. */
export interface DocBlocks {
  blocks(): Block[];
  block(id: string): Block | undefined;
  setText(block: string, text: string): void;
  textRuns(block: string): TextRun[];
  replaceText(block: string, start: number, length: number, text: string): void;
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
