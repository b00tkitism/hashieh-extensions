import type { TextStyle } from "./blocks.js";

/** Named colors from the editor palette. The app supplies theme-specific values. */
export type TextColor =
  | "red" | "orange" | "yellow" | "green"
  | "teal" | "blue" | "purple" | "grey";

/** Omit a field to keep it. Use false to clear a boolean or null for a link or color. */
export type RichStyle = TextStyle & {
  color?: TextColor | null;
  background?: TextColor | null;
};

/** UTF-16 offsets into the accompanying plain text. Unknown marks stay in the document. */
export interface RichRun {
  offset: number;
  length: number;
  style: RichStyle;
}

/** Check env.supports("rich-formatting"). Copy the version from ctx.inline.get(). */
export interface InlineFormat {
  blockId: string;
  version: string;
  offset: number;
  length: number;
  style: RichStyle;
}
