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
export interface Command {
  id: string;
  title: string;
  keybinding?: string;
  /** SVG path data, 24 by 24 view box. */
  icon?: string;
  editor?: {
    surfaces: Surface[];
    title?: string;
    aliases?: string[];
    flavours?: string[];
    selection?: "text" | "caret" | "block";
    write?: boolean;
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
