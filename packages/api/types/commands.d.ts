import type { Disposable, Json } from "./common.js";

export type Surface = "toolbar" | "more" | "slash" | "mobile";
/**
 * A block, or text in it, when it was read. One can be a block of a page or
 * canvas, an image, or the block that a toolbar or marker belongs to.
 */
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
  /**
   * Opaque. Differs after every change to the text or properties of this
   * block, by anyone, even if the change was undone. Blocks nested below it do
   * not count. Values from before a restart or reload never match.
   */
  readonly revision: string;
};
/**
 * AFFiNE's menus for notes. `env.supports("doc-menus")` tells whether the app
 * shows plugin commands there.
 *
 * - `doc.header`: a button above the open note. In a narrow window and on
 *   mobile, an entry in the note's … menu.
 * - `doc.menu`: the … menu of the open note.
 * - `docs.context`: the menu of a note in lists and in the sidebar, and the
 *   bar for several selected notes.
 * - `app.export`: beside AFFiNE's own exports of the open note.
 *
 * None of them appears for a note in the trash.
 */
export type CommandMenu =
  | "doc.header"
  | "doc.menu"
  | "docs.context"
  | "app.export";
/** The notes a menu was opened for. The handler's only argument. */
export type DocsTarget = {
  menu: CommandMenu;
  /** The ID of the current workspace: `docs.get({ id: workspace }, docId)`. */
  workspace: string;
  /** At least one. More than one only with `docs.multiple`. */
  docIds: string[];
};
export interface Command {
  /** Starts with the plugin ID or its last segment, then a dot. */
  id: string;
  title: string;
  /**
   * "$mod+Shift+KeyY": modifiers, then a character or KeyboardEvent.code. $mod
   * is Command on Apple devices and Control elsewhere; the others are Shift,
   * Alt, Control and Meta. Separate presses in a sequence with a space.
   *
   * A letter also works while the keyboard types another alphabet, by its
   * position. Nothing runs while an input method composes text. On Apple
   * devices, Option with a character key types text, so shortcuts with Alt
   * alone get Command added there. The palette shows the result.
   */
  keybinding?: string;
  /**
   * Where the shortcut works. "editor": while the cursor or selection is in a
   * note, and not in dialogs, panels, the title or fields inside blocks. "app":
   * everywhere. Commands with `editor` never run on a note behind the one in
   * use. The default is "editor" if the command has `editor.write`,
   * `editor.flavours` or `editor.selection`, and "app" otherwise.
   */
  keybindingScope?: "editor" | "app";
  /** SVG path data, 24 by 24 view box. */
  icon?: string;
  /**
   * AFFiNE's menus for notes that show the command. No editor has to be open.
   * The handler gets a {@link DocsTarget}. The palette also lists the command
   * and runs it without one.
   */
  menus?: CommandMenu[];
  /** What the command needs from the notes in `menus`. */
  docs?: {
    /**
     * Disable the entry unless the user can edit every note. An unknown right,
     * for example offline, does not disable it, so writes can still fail.
     */
    write?: boolean;
    /**
     * Also offer the command when several notes are selected. Without it the
     * handler always gets exactly one.
     */
    multiple?: boolean;
  };
  /**
   * Menus, and what the command needs. `flavours`, `selection` and `write`
   * also hold for shortcuts and the palette: the handler does not run without
   * a match. It gets the Selection, or no argument when nothing or several
   * blocks are selected. Read those with `selection.getAll()`. If they change
   * while the plugin starts, the handler does not run.
   */
  editor?: {
    surfaces: Surface[];
    title?: string;
    aliases?: string[];
    flavours?: string[];
    /** "text": some selected text, also across blocks. "block": whole blocks. */
    selection?: "text" | "caret" | "block";
    /** Hide the command where the user cannot edit. */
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
  /**
   * Return a label, `false` to refuse the command, or `undefined` for the
   * default. Called for one target at a time, not for several blocks.
   */
  present(
    id: string,
    fn: (
      selection: Selection,
      source: Surface | "palette" | "shortcut",
    ) => string | false | undefined,
  ): Disposable;
  /**
   * Refine a command in `menus`: return its label, `false` to leave it out, or
   * `undefined` for the title in the manifest. Called each time a menu opens,
   * so answer at once. Before the plugin has started, the menu shows the title.
   */
  presentMenu(
    id: string,
    fn: (target: DocsTarget) => string | false | undefined,
  ): Disposable;
  register(id: string, fn: (...args: Json[]) => unknown): Disposable;
  execute(id: string, ...args: Json[]): Promise<unknown>;
}
export interface SelectionAccess {
  get(): Selection | undefined;
  /** Includes the endpoints and intervening blocks of a multi-block range. */
  getAll(): Selection[];
  /**
   * Whether the targets can still be used: the note is available, the blocks
   * have the same revision, and those that were writable still are. Call it
   * after waiting and right before a write. The user may have moved on to
   * another place or note, so take the document from `docs.get`, or compare
   * `docs.current()`. True for an empty list.
   */
  isValid(targets: Selection[]): boolean;
  /**
   * Whether the user still has exactly this selected, unchanged. False for a
   * block that was only hovered or marked. Use `isValid` before writing.
   */
  isCurrent(expected: Selection[]): boolean;
  onDidChangeAll(fn: (targets: Selection[]) => void): Disposable;
  set(
    at: Pick<Selection, "workspace" | "doc" | "id" | "offset" | "length">,
  ): void;
  onDidChange(fn: (at: Selection | undefined) => void): Disposable;
}
