/** Extra content for an explicit, built-in page block. All text is literal. */
export interface NativeBlockExtra {
  blockId: string;
  /** A short label above the block. Up to 60 UTF-16 units. */
  badge?: string;
  /** Up to 256 UTF-16 units before the native renderer. */
  before?: string;
  /** Up to 256 UTF-16 units after the native renderer. */
  after?: string;
  /**
   * Up to three distinct IDs of your editor commands. Buttons appear below
   * the block. Each command receives the whole block as its target, or a
   * one-element list with editor.multiple. A presenter receives source
   * "block". Actions that require text, a caret or submenus do not fit here.
   */
  actions?: readonly string[];
}
