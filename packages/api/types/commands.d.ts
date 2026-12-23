import type { Disposable, Json } from "./common.js";

export type Surface = "toolbar" | "more" | "slash" | "mobile";
export type Selection = {
  workspace: string;
  doc: string;
  id: string;
  flavour: string;
  /** UTF-16 code units. -1 denotes a whole-block selection. */
  offset: number;
  length: number;
  selected: string;
  writable: boolean;
};
export type CommandMenu =
  | "doc.header"
  | "doc.menu"
  | "docs.context"
  | "app.export";
export interface Command {
  /** Starts with the plugin ID or its last segment, then a dot. */
  id: string;
  title: string;
  /**
   * "$mod+Shift+KeyY": modifiers, then a character or KeyboardEvent.code. $mod
   * is Command on Apple devices and Control elsewhere; the others are Shift,
   * Alt, Control and Meta. Separate presses in a sequence with a space. On
   * macOS, Option with a letter types a character, so add $mod.
   */
  keybinding?: string;
  /** SVG path data, 24 by 24 view box. */
  icon?: string;
  /** Other menus that show the command. No effect yet. */
  menus?: CommandMenu[];
  editor?: {
    surfaces: Surface[];
    title?: string;
    aliases?: string[];
    flavours?: string[];
    selection?: "text" | "caret" | "block";
    write?: boolean;
    /** Also offer it for several blocks at once. No effect yet. */
    multiple?: boolean;
    /** Commands with the same group appear together. No effect yet. */
    group?: string;
    /** Position within the group, lowest first. No effect yet. */
    order?: number;
    /** A second line in the slash menu. No effect yet. */
    description?: string;
  };
}
export interface Commands {
  has(id: string): boolean;
  list(): Command[];
  available(
    surface: Surface,
  ): { id: string; title: string; aliases: string[]; icon?: string }[];
  present(
    id: string,
    fn: (selection: Selection, surface: Surface) => string | false | undefined,
  ): Disposable;
  register(id: string, fn: (...args: Json[]) => unknown): Disposable;
  execute(id: string, ...args: Json[]): Promise<unknown>;
}
export interface SelectionAccess {
  get(): Selection | undefined;
  /** Includes the endpoints and intervening blocks of a multi-block range. */
  getAll(): Selection[];
  isCurrent(expected: Selection[]): boolean;
  onDidChangeAll(fn: (targets: Selection[]) => void): Disposable;
  set(
    at: Pick<Selection, "workspace" | "doc" | "id" | "offset" | "length">,
  ): void;
  onDidChange(fn: (at: Selection | undefined) => void): Disposable;
}
