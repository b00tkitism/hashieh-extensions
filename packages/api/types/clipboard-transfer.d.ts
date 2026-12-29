import type { Workspace } from "./common.js";

/** Request a host-reviewed native copy. Includes both AFFiNE and ordinary
 * clipboard formats. The user pastes in the destination with its usual
 * paste action. No clipboard payload is returned to the extension.
 *
 * Requires clipboard-transfer, clipboard.copy and notes.read. Binary files
 * additionally require storage. Cloud notes need live copy permission.
 * Both methods return "cancelled" when the user declines. */
export interface ClipboardTransfer {
  /** Copy the active page's selected text or selected whole blocks.
   * Requires editor.observe. A caret alone is not a selection. */
  requestCopySelection(
    workspace: Workspace,
    docId: string,
    options?: { signal?: AbortSignal },
  ): Promise<"copied" | "cancelled">;

  /** Copy distinct page blocks in the supplied order, including descendants.
   * Choose at most 64 blocks in total and 1 MiB of unique files. */
  requestCopyBlocks(
    workspace: Workspace,
    docId: string,
    blockIds: string[],
    options?: { signal?: AbortSignal },
  ): Promise<"copied" | "cancelled">;
}
