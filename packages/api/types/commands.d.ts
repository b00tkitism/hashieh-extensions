import type { Disposable, Json } from "./common.js";
import type { NativeCommands } from "./native-commands.js";
import type { ServiceValue } from "./plugins.js";

export type Surface = "toolbar" | "more" | "slash" | "mobile";
/**
 * What kind of thing is selected.
 *
 * - `text`: a caret or a range of text, and every block of a range over several.
 * - `block`: a whole block of a page, or one that a toolbar or marker belongs to.
 * - `image`: an image that the user clicked.
 * - `cell`: something inside a table or database, whose block `id` names.
 *   `offset` is -1, because the text is not that of the block, and `selected`
 *   is the selected text of the cell. Read and write cells through the
 *   properties of the block.
 * - `canvas`: a block that is selected on a canvas.
 *
 * Shapes, connectors and other drawings are no blocks. They are missing here:
 * use `canvas.selection()`. A selection in a title, a panel or a field is
 * missing as well.
 */
export type SelectionKind = "text" | "block" | "image" | "cell" | "canvas";
/** A block, or text in it, when it was read. */
export type Selection = {
  /** Available with `env.supports("editor-commands")`. */
  kind: SelectionKind;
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
/** What `selection.set` needs. Any {@link Selection} will do. */
export type SelectionPlace = Pick<
  Selection,
  "workspace" | "doc" | "id" | "offset" | "length"
> &
  Partial<Pick<Selection, "kind" | "revision" | "selected">>;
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
   *
   * One press runs one command. AFFiNE's own shortcuts come first, then those
   * that the user chose, then the plugin that was there first. The user sees
   * a conflict in Settings → Plugins and can choose other keys or none, so
   * never show the keys from the manifest in your own interface.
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
   * blocks are selected. Read those with `selection.getAll()`, or set
   * `multiple` to get them. If they change while the plugin starts, the
   * handler does not run. After a choice from {@link CommandState}, its ID
   * comes as the second argument.
   *
   * Something inside a table or database, of the kind "cell", is only offered
   * in menus to commands whose `flavours` name `affine:table` or
   * `affine:database`.
   */
  editor?: {
    /**
     * At least one, each once. "toolbar" is a button of the toolbar over
     * selected text and "more" an entry in its More menu: take one of them, a
     * manifest with both is rejected. "slash" is the slash menu and "mobile"
     * the bar over the keyboard.
     */
    surfaces: Surface[];
    title?: string;
    aliases?: string[];
    flavours?: string[];
    /** "text": some selected text, also across blocks. "block": whole blocks. */
    selection?: "text" | "caret" | "block";
    /** Hide the command where the user cannot edit. */
    write?: boolean;
    /**
     * Also offer it for several blocks at once, such as a range of text over
     * three paragraphs or two images. The handler and the presenter then always
     * get `Selection[]`, also for one block. The list is empty if the command
     * was started from the palette or by its shortcut without a selection. A
     * command with `write` is offered only if the user can edit all blocks.
     */
    multiple?: boolean;
    /**
     * Commands with the same group appear together, set apart from others. The
     * slash menu shows the name as a heading. Groups of several plugins with
     * the same name are one.
     */
    group?: string;
    /** Position within the group, lowest first. The default is 0. */
    order?: number;
    /** A second line in the slash menu. */
    description?: string;
  };
}
/** An entry of a menu that opens from a command. */
export interface CommandChoice {
  /** The handler gets it as its second argument. */
  id: string;
  title: string;
  /** SVG path data, 24 by 24 view box. The default is that of the command. */
  icon?: string;
  active?: boolean;
  disabled?: boolean;
}
/** How a command looks for what is selected. */
export interface CommandState {
  /** The default is the title in the manifest. */
  title?: string;
  /**
   * Whether a toggle is on, such as Bold on bold text. Leave it out for
   * commands that are no toggles. The slash menu and the palette ignore it.
   */
  active?: boolean;
  /**
   * Show the command, but do not let the user start it. The slash menu leaves
   * it out, and the palette and the shortcut do not run it.
   */
  disabled?: boolean;
  /**
   * Open a menu with these entries instead of running at once. The More menu
   * and the slash menu find them by their titles. The palette and the shortcut
   * run the command without a choice, so ask or use a default then.
   */
  items?: CommandChoice[];
}
/** An entry as a menu shows it. */
export interface AvailableCommand extends CommandState {
  id: string;
  title: string;
  aliases: string[];
  icon?: string;
  group?: string;
  description?: string;
}
/** What a presenter gets: a list only if the command has `editor.multiple`. */
export type CommandPresenter = (
  selection: Selection & Selection[],
  source: Surface | "palette" | "shortcut" | "block",
) => string | false | undefined | CommandState;
/** `app` marks a command of AFFiNE itself. */
export interface ListedCommand extends Command {
  app?: true;
}
// A handler of these arguments, unless no caller can pass them. `unknown` is
// fine. While `Args` is open, as in an author's generic helper, TypeScript only
// accepts a handler that fits every branch it cannot rule out. It rules out a
// check for `never`, but not one for `true`. So nothing is refused there.
type CommandHandler<Args extends any[]> = [Passable<Args>] extends [never]
  ? (...args: ServiceValue[]) => unknown
  : OpenHandler<Args, Args>;
type Passable<Args extends any[]> = [Args] extends [
  { [Key in keyof Args]: unknown extends Args[Key] ? Args[Key] : ServiceValue },
]
  ? true
  : never;
// `Limit` is `any[]` for `Parameters<Commands["register"]>[1]` and in stand-ins
// for the API. Those take, and call, a handler of any arguments.
type OpenHandler<Args extends any[], Limit> = Limit extends symbol[]
  ? (...args: any[]) => unknown
  : ((...args: Args) => unknown) | AnyHandler;
// For a union of handlers, which has no single `Args`. TypeScript compares the
// arguments of methods both ways, so it takes `Selection` and `Selection[]`, but
// no function. The second signature keeps TypeScript from taking the types of
// untyped arguments from here.
type AnyHandler = {
  run(...args: ServiceValue[]): unknown;
  run<T>(...args: ServiceValue[]): unknown;
}["run"];
export interface Commands {
  /** Stable application commands with typed arguments and results.
   * Check env.supports("native-commands") before using this interface. */
  readonly native: NativeCommands;
  /**
   * Whether a plugin that is on has this command. With `includeApp`, also
   * whether AFFiNE has it.
   */
  has(id: string, options?: { includeApp?: boolean }): boolean;
  /**
   * The commands of all plugins that are on. With `includeApp`, those of AFFiNE
   * follow, with only an ID and a title in the user's language. Their IDs can
   * change with the version of AFFiNE, and some exist only while a note is open.
   * `includeApp` needs `env.supports("plugin-services")`.
   */
  list(options?: { includeApp?: boolean }): ListedCommand[];
  /**
   * What a menu offers for these targets, in its order. The default is the
   * current selection. Empty if one of them has changed or gone since.
   */
  available(surface: Surface, targets?: Selection[]): AvailableCommand[];
  /**
   * Refine a command with `editor`: return its label or its
   * {@link CommandState}, `false` to refuse it, or `undefined` for the default.
   * Called while a menu opens, so answer at once, from what you already have.
   * If it throws or returns a promise, the command is left out.
   *
   * It only counts while the plugin is active. Before that, menus show what the
   * manifest says, so a plugin whose menus depend on it also needs `onDoc` or
   * `onWorkspace` in `activation`. It is asked again before the handler runs,
   * and can then still refuse.
   *
   * Without `editor.multiple`, it is called for one target at a time. Call
   * `refresh` when the answer has changed for another reason than the
   * selection. An open toolbar follows.
   */
  present(
    id: string,
    fn: CommandPresenter,
  ): Disposable & {
    /** With `env.supports("editor-commands")`. */
    refresh(): void;
  };
  /**
   * Add a command that the manifest cannot know, such as one for each template
   * of the user. It works like a declared one, but not in `menus`, and lasts
   * until you dispose of it or the plugin stops. So does its handler: do not
   * call `register` for it. Its ID starts like those in the manifest, and
   * should stay the same, because the user's choice of a shortcut belongs to
   * it. Fails with `conflict` if the ID is taken. Available with
   * `env.supports("editor-commands")`.
   */
  add<Args extends any[] = Json[]>(
    command: Omit<Command, "menus" | "docs"> & { run: CommandHandler<Args> },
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
  /**
   * Set what a command from the manifest does. A handler can name the types of
   * its arguments, but nothing checks them at run time: another plugin can pass
   * anything that {@link ServiceValue} allows.
   */
  register<Args extends any[] = Json[]>(
    id: string,
    fn: CommandHandler<Args>,
  ): Disposable;
  /**
   * Run a command of your own, of another plugin or of AFFiNE, and wait for it.
   * Starts the plugin that owns it. If your plugin counts on a command of
   * another one, name that plugin in `optionalDependencies`, so that users see
   * it, and check `has` first.
   *
   * Another plugin gets a copy of the arguments, and you get a copy of the
   * result, as with `plugins.invoke`; other values than JSON, ArrayBuffer and
   * Blob are refused with `invalid`. The result is `undefined` if it cannot be
   * copied, because the command has worked. There is no time limit, since
   * commands often ask the user something. Rejects with `closed` if the other
   * plugin stops meanwhile, and with `disposed` if yours does. Your own commands
   * get and return the values themselves. With service-contracts, the host
   * rechecks both participants' access and reports a provider exception as
   * provider_failed without its private details.
   *
   * AFFiNE's commands take no arguments, which fail with `invalid`, and return
   * nothing. An unknown ID fails with `not_found`.
   *
   * While your plugin starts, a command of your own, or of a plugin that waits
   * for yours, runs once `activate` has finished, for example after a click.
   * So never wait for one in `activate`: call your function directly there. The
   * call fails with `unavailable` when half of your ten seconds have passed,
   * which leaves `activate` the other half.
   */
  execute(id: string, ...args: ServiceValue[]): Promise<unknown>;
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
  /**
   * Select a place, or several, in the active note. The result of `getAll` can
   * be restored, for example after a prompt. An empty list selects nothing.
   *
   * Several texts have to follow each other: to the end of the first, all of
   * those between, and from the start of the last. Several whole blocks have to
   * be of one kind. Fails with `invalid` for anything else and for the kind
   * "cell", and with `stale` if the note is not the active one, a block is gone
   * or a `revision` no longer matches. Leave out `revision` after you changed
   * the text yourself. The old selection then stays.
   *
   * Moves the focus to the note, unless something else has it.
   */
  set(at: SelectionPlace | SelectionPlace[]): void;
  /**
   * Where these places are in the window, from top to bottom: one rectangle for
   * each line of text, and one for each whole block. The default is what is
   * selected. A caret has no width. Parts that are not shown have none, for
   * example in another note or a closed toggle.
   *
   * They are right until the page scrolls or changes. For a panel at the
   * selection, pass a function: `anchor: () => ctx.selection.rects(at)[0]`.
   * Available with `env.supports("editor-commands")`.
   */
  rects(at?: SelectionPlace | SelectionPlace[]): DOMRect[];
  onDidChange(fn: (at: Selection | undefined) => void): Disposable;
}
