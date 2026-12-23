import type { Disposable } from "./common.js";

export interface EditorUI {
  /** Offsets in one logical line of rich text. No document or history writes. */
  decorateText(options: {
    ranges(text: string): Iterable<{ start: number; end: number }>;
    tone?: "accent" | "warning" | "success";
    click?(text: string): void;
  }): Disposable;
  /**
   * Buttons beside blocks, in every pane that shows the note. One runs the
   * command with its whole block as the target; `editor.write` still applies.
   * `set` replaces the markers of one note and keeps those of others. An empty
   * list removes them. Switching workspaces removes all.
   */
  registerBlockMarkers(
    command: string,
  ): Disposable & { set(docId: string, blockIds: string[]): void };
}
