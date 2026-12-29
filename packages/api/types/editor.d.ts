import type { Selection } from "./commands.js";
import type { Disposable, WorkspaceInfo } from "./common.js";
import type { DocHandle } from "./docs.js";
import type { EditingContextOptions } from "./editing-contexts.js";
import type { EditorInstance, EditorUpdate } from "./editor-instances.js";
import type { EditorSuggestionGroup } from "./editor-suggestions.js";
import type { NativeBlockExtra } from "./native-block-extras.js";

export type DecorationTone =
  | "accent"
  | "warning"
  | "success"
  | "error"
  | "muted";
/** A background, colored text, a line below the text or a wavy one. */
export type DecorationLook = "fill" | "text" | "underline" | "wavy";
/** Part of a line, in UTF-16 units from its start. */
export interface DecorationRange {
  start: number;
  end: number;
  /** The default is that of the options, or "accent". */
  tone?: DecorationTone;
  /** The default is that of the options, or "fill". */
  look?: DecorationLook;
  /** Anything that `click` needs. It stays in memory. */
  data?: unknown;
}
/** The line that is decorated. */
export interface DecoratedLine {
  docId: string;
  blockId: string;
  /** For example "affine:code", where `#` starts no tag. */
  flavour: string;
  /**
   * Where the line starts in the text of the block, in UTF-16 units. It is -1
   * in a cell or a caption, which has a text of its own.
   */
  offset: number;
}
export interface Decoration extends Disposable {
  /**
   * Whether this browser can draw decorations. It is false in browsers without
   * the CSS Custom Highlight API, where `ranges` is never called. Offer the
   * information in another way there, for example in a panel.
   */
  readonly supported: boolean;
  /**
   * Call `ranges` again for the visible lines, after something outside the text
   * has changed, such as a setting or the answer of a spelling service. With
   * IDs, only for these blocks.
   */
  refresh(blockIds?: string | string[]): void;
}

export interface EditorUI {
  /**
   * Color parts of the text on this screen. It changes neither the notes nor
   * their history. `ranges` runs for each line that appears or changes, so
   * return at once from what you already know. The ranges must be in order and
   * must not overlap, and must leave out U+FFFC, which stands for an inline
   * object such as a link to a note.
   *
   * The second arguments, tones and looks per range, `supported` and `refresh`
   * are available with `env.supports("editor-input")`.
   */
  decorateText(options: {
    ranges(text: string, line: DecoratedLine): Iterable<DecorationRange>;
    tone?: DecorationTone;
    look?: DecorationLook;
    click?(text: string, range: DecoratedLine & DecorationRange): void;
  }): Decoration;
  /**
   * Buttons beside blocks, in every pane that shows the note. One runs the
   * command with its whole block as the target; `editor.write` still applies.
   * `set` replaces the markers of one note and keeps those of others. An empty
   * list removes them. Switching workspaces removes all.
   */
  registerBlockMarkers(
    command: string,
  ): Disposable & { set(docId: string, blockIds: string[]): void };
  /**
   * Show plain text, badges and buttons around native page blocks. Requires
   * notes.read and, if any action has editor.write, workspace.write. One set of
   * up to 128 distinct blocks per note. Dispose it before replacing it.
   * Check env.supports("native-block-extras").
   */
  registerBlockExtras(
    workspace: WorkspaceInfo,
    docId: string,
    extras: readonly NativeBlockExtra[],
  ): Promise<Disposable>;
}

/** Text in a block, in UTF-16 units. */
export interface TextRange {
  docId: string;
  blockId: string;
  flavour: string;
  offset: number;
  length: number;
}
export interface EditorKeyEvent {
  readonly key: string;
  readonly code: string;
  readonly repeat: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  /** Like `selection.getAll()`. Reading it takes time, so check `key` first. */
  readonly selections: Selection[];
}
/** Which plugin and which blocks come first. */
export interface EditorHookOptions {
  /**
   * Only for these kinds of blocks. Without it, input rules, completions and
   * transfers leave out code blocks and everything inside tables and databases,
   * and key handlers leave out nothing. Naming "affine:table" or
   * "affine:database" lets a transfer handler take part there. Input rules and
   * completions cannot work in cells, and throw "invalid" for these two.
   */
  flavours?: string[];
  /** Higher numbers come first. The default is 0. */
  priority?: number;
}
export interface InputMode {
  /**
   * Keep the keyboard, on-screen keyboards and input methods from typing,
   * deleting and splitting text. Shortcuts, arrows, Undo and pasting go on
   * working. Key handlers still get every key.
   */
  blockTextInput: boolean;
  /** "block" covers the character after the caret. The default is "bar". */
  caret?: "bar" | "block";
  /**
   * Shown in the corner of the note and announced to screen readers, up to 40
   * characters. Always tell the user why typing does nothing.
   */
  label?: string;
}
export interface InputRule extends EditorHookOptions {
  /**
   * What the user has typed, up to the caret. The host adds the `$`. It sees
   * the line before the caret, and never inline code, formulas or links to
   * notes. The flags `g`, `m` and `y` have no effect.
   */
  match: RegExp;
  /** The new text, at once, or undefined to leave the text as it is. */
  replace(match: RegExpExecArray, at: TextRange): string | void;
}
export interface CompletionItem {
  title: string;
  /** A second line. */
  description?: string;
  /** SVG path data, 24 by 24 view box. */
  icon?: string;
  /** What replaces the trigger and the query. The default is the title. */
  text?: string;
}
export interface CompletionOptions<
  T extends CompletionItem = CompletionItem,
> extends EditorHookOptions {
  /**
   * A string such as ":" opens the list when it stands at the start of a word,
   * and what follows is the query. A RegExp must match up to the caret. Its
   * first group is the query, or else the whole match. "/", "@" and "[["
   * belong to AFFiNE and throw "conflict".
   */
  trigger: string | RegExp;
  /**
   * Up to 100 items, best first. Called for every change of the query. `signal`
   * aborts when the query changes or the list closes. An answer that comes
   * later is never shown.
   */
  provide(
    query: string,
    context: { signal: AbortSignal; selection: Selection },
  ): readonly T[] | Promise<readonly T[]>;
  /**
   * Do something else than insert `text`. `range` is the trigger with the
   * query. Everything that you change in `doc` before you return is one Undo
   * step, so do not make it async.
   */
  apply?(item: T, context: { doc: DocHandle; range: TextRange }): void;
}
export interface TransferOptions extends EditorHookOptions {
  /**
   * MIME types of the data or the files, such as "text/uri-list" or "image/*",
   * or "Files" for any file.
   */
  types: string[];
  /**
   * Also when several blocks are selected. The handler then always gets a list
   * of selections.
   */
  multiple?: boolean;
}
export interface TransferData {
  kind: "paste" | "drop";
  types: string[];
  /** The type "text/plain". */
  text?: string;
  /** The type "text/html". */
  html?: string;
  files: File[];
  /** Copied from a note, with blocks that AFFiNE can paste as they were. */
  internal: boolean;
  /** Empty if there is no data of this type. Works later, too. */
  getData(type: string): string;
  /** Aborts when the host stops waiting. */
  signal: AbortSignal;
}
/** Writes what was pasted. Everything in it is one Undo step. */
export type TransferEdit = (doc: DocHandle) => void;
type TransferAnswer =
  | TransferEdit
  | undefined
  | void
  | Promise<TransferEdit | undefined | void>;

/**
 * Input in pages and on canvases. Everything ends when the extension stops.
 * The original editor-input hooks cover note content. Their write operations
 * require workspace.write. See the separate feature checks below for fields,
 * editor events and grouped suggestions.
 */
export interface Editor {
  /** Apply helpers to the chosen native title and cell fields. */
  registerEditingContext(options: EditingContextOptions): Disposable;
  /** Requires editor-lifecycle, editor.observe and notes.read. Up to 128
   * mounted editors in this window. Cloud workspaces need live access. */
  instances(
    ws: WorkspaceInfo, options?: { signal?: AbortSignal },
  ): Promise<EditorInstance[]>;
  /** Same permissions as instances(). Sends an initial snapshot and coalesces
   * related changes. Stop on disposal, aborted signal, grant or account change. */
  watchInstances(
    ws: WorkspaceInfo,
    listener: (event: EditorUpdate) => void,
    options?: { signal?: AbortSignal },
  ): Disposable;
  /** Check env.supports("editor-suggestions"). Needs editor.suggest,
   * notes.read and workspace.write. The host owns the picker and its triggers. */
  registerSuggestionGroup(group: EditorSuggestionGroup): Disposable;
  /**
   * Called for a key in a note before the editor and the app use it. Return
   * `true` to use the key up, at once and not from a promise. Then neither other
   * plugins nor AFFiNE get it. An open menu of AFFiNE, the shortcuts of plugins
   * and text that an input method composes come first.
   *
   * On-screen keyboards often send no keys. Use a command for something that
   * must work on phones, and `keybinding` for a single shortcut.
   */
  onKeyDown(
    handler: (event: EditorKeyEvent) => boolean | void,
    options?: EditorHookOptions,
  ): Disposable;
  /**
   * For editors with modes, such as Vim. The last mode that was set counts, and
   * the one before returns when it is disposed.
   */
  setInputMode(mode: InputMode): Disposable;
  /**
   * Replace text while the user types, such as `->` with an arrow. It runs only
   * on the device where someone types, so two people never replace the same text
   * twice. Text that was pasted, synced or written by a plugin is left alone.
   * The replacement is an Undo step of its own: Undo brings back what the user
   * typed.
   */
  registerInputRule(rule: InputRule): Disposable;
  /**
   * Suggestions beside the caret while the user types. The host draws the list,
   * and handles the keys, touch and screen readers.
   */
  registerCompletion<T extends CompletionItem>(
    options: CompletionOptions<T>,
  ): Disposable;
  /**
   * Turn something that is pasted or dropped into something else. Return
   * nothing to leave it to the next plugin and then to AFFiNE, or a function
   * that writes. A promise of either can take up to 10 seconds, but holds up the
   * paste, so look at the data first. If the place has changed in the meantime,
   * the host tells the user and pastes nothing.
   *
   * What you leave to AFFiNE after a wait still goes to the place of the paste
   * or drop, also if the user has clicked elsewhere in the note. The caret then
   * stays where the user is, and otherwise goes behind the paste. The host
   * inserts one after the other, and not while an input method composes text. If
   * the user is in another field by then, or the place of a drop is out of view,
   * the host tells the user and inserts nothing.
   *
   * `at` is the selection that a paste replaces, or the place of a drop.
   */
  onTransfer(
    options: TransferOptions & { multiple: true },
    handler: (data: TransferData, at: Selection[]) => TransferAnswer,
  ): Disposable;
  onTransfer(
    options: TransferOptions & { multiple?: false },
    handler: (data: TransferData, at: Selection) => TransferAnswer,
  ): Disposable;
}
