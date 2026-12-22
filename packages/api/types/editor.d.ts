import type { Disposable } from "./common.js";

export interface EditorUI {
  /** Offsets in one logical line of rich text. No document or history writes. */
  decorateText(options: {
    ranges(text: string): Iterable<{ start: number; end: number }>;
    tone?: "accent" | "warning" | "success";
    click?(text: string): void;
  }): Disposable;
  registerBlockMarkers(
    command: string,
  ): Disposable & { set(docId: string, blockIds: string[]): void };
}
