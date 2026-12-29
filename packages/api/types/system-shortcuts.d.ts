import type { Workspace } from "./common.js";

export type SystemShortcutResult = "registered" | "cancelled" | "conflict";

/** A desktop registration for one of this extension's own app commands. */
export interface SystemShortcuts {
  /** Ask the user to bind or replace this shortcut on this device.
   * Supported forms are $mod+Shift+F1 through F12, or $mod+Alt+Shift+A through Z.
   * The optional signal ends the registration as well as a pending request.
   * A conflict or decline keeps the previously approved assignment. */
  request(
    ws: Workspace,
    command: string,
    keybinding: string,
    options?: { signal?: AbortSignal },
  ): Promise<SystemShortcutResult>;
  /** The approved assignment for this command in the current session, or null. */
  current(command: string): string | null;
  /** End a registration and cancel any pending review for this command. */
  release(command: string): void;
}
