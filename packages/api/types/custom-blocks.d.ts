import type { RecordType } from "./structured-records.js";
import type { Disposable, Json } from "./common.js";
import type { DatabaseColumnSpec, DatabaseViewSpec } from "./database.js";
import type { Mount } from "./mount.js";

export type CustomProperties = Record<string, string | number | boolean>;
/** `true`, `0` and `""` in `defaults` stand for any value of their type. */
type Widen<P> = {
  [K in keyof P]: P[K] extends string
    ? string
    : P[K] extends number
      ? number
      : P[K] extends boolean
        ? boolean
        : P[K];
};
/**
 * The content of a block, or of one that you want to insert.
 *
 * Methods that take a type argument `P`, the type of your `defaults`, trust it.
 * The host has checked that the fields have the types of the defaults.
 */
export interface CustomBlock<P extends CustomProperties = CustomProperties> {
  flavour: string;
  /**
   * Plain text for stock AFFiNE, export and disabled views. It must contain
   * more than white space, unless the block has `editableText`.
   */
  text: string;
  /** Fields that you leave out get their default. */
  props: P;
}
/** The same block, with a reason if a stored field does not match the spec. */
export type CustomBlockState<P extends CustomProperties = CustomProperties> =
  | { status: "ready"; block: CustomBlock<P> }
  | {
      status: "invalid";
      flavour: string;
      text: string;
      /** Everything stored for the block, by its stored name. */
      stored: Record<string, Json>;
      reason: string;
    };
/**
 * Where a block goes: beside another one, or as the last child of `parent`.
 * Give at most one of the three. Without any, it goes to the end of the page.
 *
 * To name a custom block, use its own ID. The host puts such a block into a
 * paragraph with the same text and hides that paragraph. The block counts as
 * the whole of it, so nothing lands between the two. As a `parent`, it needs
 * `children: true`.
 */
export type BlockPosition = {
  before?: string;
  after?: string;
  parent?: string;
  /**
   * If the neighbour is an empty line without children, take its place. For a
   * command that ran on an empty line. A line with text stays.
   */
  replaceEmpty?: boolean;
};
/** What the view of an inline token gets. */
export interface InlineProps {
  /** The values of `name` and `fields`, or "" where the text has none. */
  fields: Readonly<Record<string, string>>;
  /**
   * The block with the token. Missing where `doc` methods cannot change the
   * text, such as in a table cell or a title.
   */
  docId?: string;
  blockId?: string;
  readonly: boolean;
  /**
   * Where the token is in the text of the block at the moment, for
   * `doc.setInline` and `doc.replaceText`. Call it when you need it, as edits
   * move the token without an update. Undefined if the token is just changing.
   */
  range(): { start: number; length: number } | undefined;
}
/** What a file viewer gets. A file that is replaced gets a new view. */
export interface FileViewerProps {
  file: Blob;
  name: string;
  /** The attachment, for example for `doc.records`. */
  docId: string;
  blockId: string;
  /** Aborted when the view is removed. */
  signal: AbortSignal;
}
/** Only available inside synchronous configure(). Views may mount before activation. */
export interface ConfigureHost {
  /** Declare a stable type synchronously. Workspace installation is a separate, authorized action. */
  registerRecordType(spec: RecordType): void;
  /**
   * Adds a block type. The host gives each block what native blocks have: a
   * click or an arrow key selects it, Backspace, Delete, cut, copy, paste,
   * moving and dragging work on it, and its toolbar has Copy, Duplicate, Delete
   * and the commands whose `editor.flavours` name it.
   *
   * A click on a control, such as a button, a field, a link or anything with a
   * `tabindex`, does not select the block. For another element, call
   * `preventDefault()` on the `click` event.
   *
   * Keys pressed on such a control are the control's: Backspace does not delete
   * the block, and arrows and Tab do not move in the note. Shortcuts with Ctrl
   * or Command still reach the editor, as does Escape. To move things with a
   * pointer or the keyboard in a view, use `ctx.ui.sortable`.
   */
  registerBlock<P extends CustomProperties>(spec: {
    flavour: string;
    version: number;
    /** What the block is, such as "Flashcard", for screen readers. They read
     * the text of the block as its name. */
    label?: string;
    /**
     * Let the block hold lines, as a box or a toggle does. Call
     * `renderChildren(el)` in the mount to show them in the view. They are
     * normal blocks: the user types, selects, indents and drags there as
     * elsewhere, and can put in any block that fits below a paragraph.
     *
     * The lines belong to the block. They move, copy and go with it, and
     * `doc.insertBlock(id, …)` adds one. In the note, they are the other
     * children of the paragraph around the block, `doc.parent(id)`. So clients
     * without the plugin show the text of the block with the lines below it,
     * and the user can edit both there.
     *
     * AFFiNE releases without this plugin system show them too. In those, a
     * Backspace at the start of the text above the lines removes the lines,
     * until Undo.
     */
    children?: boolean;
    /**
     * Let the user edit the text of the block in the view, with the formats,
     * links and tokens of a normal line. Call `renderText(el)` in the mount to
     * show it. Until then, it is a line below the view.
     *
     * The text can be empty. Backspace at its start takes the block away and
     * leaves the line, and so does turning the line into a list, say. With
     * `children`, Enter goes on in the first line. For `doc` methods that change
     * a part of the text, such as `formatText`, use `doc.parent(id)`.
     */
    editableText?: boolean;
    /**
     * Let the block be an element of the canvas too, see the kind `custom` of
     * `CanvasElement`. The feature `"canvas-blocks"` says whether the host has
     * this. The view fills the element, so give its root `height: 100%` and use a
     * `ResizeObserver` if it draws for a size. It gets `onCanvas: true` there. The
     * first click selects the element, the next one goes into the view. Not
     * together with `children`.
     */
    canvas?: {
      /** The least width and height that the user can give it: 24 by default. */
      minSize?: readonly [number, number];
      /**
       * `aspect` keeps the proportions. The default is `free`. The height never
       * follows the content, and the toolbar has no size or scale for it: Resize
       * & Align only moves it, and also a group or frame that contains one.
       */
      resize?: "free" | "aspect" | "none";
      /** Whether connectors can end at it. The default is `true`. */
      connectable?: boolean;
      /**
       * An SVG for `Canvas.render`, which copies the view otherwise. Needed for
       * what cannot be copied, such as WebGL or a frame, and sharp at any size.
       * Scripts and files from elsewhere do not work in it.
       */
      renderStatic?(
        block: CustomBlock<Widen<P>>,
        size: readonly [width: number, height: number],
      ): string;
    };
    /**
     * What a file, a copy or a paste into another app holds for the block. The
     * feature `"block-adapters"` says whether the host has this. Without it, and
     * if it throws, is not a string or is blank, that is the text of the block.
     * Lines in the block follow below. PDF files and clients without the plugin
     * always have the text, so keep it useful.
     *
     * Runs without the view, perhaps before `activate`, for a note that may not
     * be open. So use only `block`, and return at once.
     */
    export?: {
      /** Used as it is. To read it back, write a fence, see `import`. */
      markdown?(block: CustomBlock<Widen<P>>): string;
      /** Only text elements, tables, links and pictures stay, without styles. */
      html?(block: CustomBlock<Widen<P>>): string;
    };
    /**
     * Read the block back from Markdown that is imported or pasted: a code block
     * whose language is `fence`, such as "chart".
     */
    import?: {
      fence: string;
      /**
       * `source` is what is between the fences. Return this type of block, or
       * undefined to leave the code block as it is, which an error does too.
       */
      parse(source: string): CustomBlock<Widen<P>> | undefined;
    };
    /** Flat scalar schema. The text fallback is supplied by the host. */
    defaults: P;
    /** Keep original stored names/types across a rename or type
     * change. Both transforms must be pure, synchronous and lossless. The
     * host checks both directions before writing. No writes on view mount. */
    storage?: {
      defaults: CustomProperties;
      decode(stored: Readonly<CustomProperties>): Widen<P>;
      encode(current: Readonly<Widen<P>>): CustomProperties;
    };
    /**
     * Shows the block. Return an `update`, or use mountReact or mountLit, so
     * that an edit keeps the focus and state of the card. A field that saves
     * as the user types gets its own edit back; leave the field alone while it
     * has focus.
     *
     * `selected` says that the user selected the block. The host marks it, so
     * most views can ignore this. A view without `update` is not mounted again
     * when only this changes.
     *
     * If the mount throws, the host shows the text of the block with a button
     * to try again, and lists the error in the plugin's details in Settings. If
     * the stored fields do not match `defaults`, it shows the text alone; see
     * `readCustomBlock` for a repair.
     *
     * With `children` or `editableText`, give `renderChildren` and `renderText`
     * an empty element each. The host fills it, and empties it on `dispose`. You
     * can call them later than the mount and move the element. Put the text
     * before the lines. Return an `update`, or the user loses the caret when
     * the view starts over. The text alone never causes that.
     *
     * ```ts
     * mount(el, { renderText, renderChildren }) {
     *   const title = el.appendChild(document.createElement("div"));
     *   const body = el.appendChild(document.createElement("div"));
     *   const slots = [renderText(title), renderChildren(body)];
     *   return {
     *     update: () => {},
     *     dispose: () => slots.forEach((slot) => slot.dispose()),
     *   };
     * }
     * ```
     *
     * Data that changes often, or is not a flat scalar, such as a list or
     * nested JSON, belongs in `doc.records` with `doc.watchRecords`. The mount gets no context and can
     * run before `activate`. Declare `onBlock:<flavour>` and wait for it:
     *
     * ```ts
     * const context = Promise.withResolvers<PluginContext>();
     * export const activate = (ctx: PluginContext) => context.resolve(ctx);
     * // In the mount: context.promise.then(ctx => …), unless disposed by then.
     * ```
     */
    mount: Mount<
      CustomBlock<Widen<P>> & {
        id: string;
        docId: string;
        readonly: boolean;
        selected: boolean;
        /** Only with `canvas`: whether the view fills an element of the canvas. */
        onCanvas?: boolean;
        /** Needs `children: true` and shows the lines of the block in `el`. */
        renderChildren(el: HTMLElement): Disposable;
        /** Needs `editableText: true` and shows the text of the block in `el`. */
        renderText(el: HTMLElement): Disposable;
      }
    >;
  }): void;
  /**
   * Adds a format for text: a mark, or a token that shows a view in place of a
   * piece of text. Declare `name` and `fields` as `inlineAttributes`.
   *
   * A mark puts `<mark class="...">` around its text. The text stays editable.
   *
   * A token is text such as `((abc))`, made of the prefix, the value of `name`
   * and the suffix. Clients without the plugin show that text. For the user it
   * is one object: an arrow key goes over it, and Backspace and Delete remove
   * it as a whole.
   */
  registerInline(
    spec: { name: string } & (
      | { mark: string }
      | {
          fields?: string[];
          /** Only complete tokens, prefix + value + suffix, become interactive. */
          prefix: string;
          suffix: string;
          /**
           * Shows one token. An edit in the same line can give the view another
           * token, so take every value from the props in `update`.
           *
           * ```ts
           * button.onclick = async () => {
           *   const { fields, docId, blockId, range } = props;
           *   const doc = await ctx.docs.current();
           *   const at = range();
           *   if (doc?.id === docId && blockId && at) {
           *     doc.transact(() =>
           *       doc.setInline(blockId, at.start, at.length, { myDate: next }),
           *     );
           *   }
           * };
           * ```
           */
          mount: Mount<InlineProps>;
        }
    ),
  ): void;
  /**
   * Shows links to a site in a frame. The user picks "Embed view" for a link,
   * as for the sites that AFFiNE knows. The note only stores the link and the
   * address of the frame, so other clients show the link in their own way.
   *
   * ```ts
   * host.registerEmbed({
   *   name: "design",
   *   match: (url) => new URL(url).hostname === "design.example.org",
   *   src: (url) => url.replace("/file/", "/embed/"),
   * });
   * ```
   */
  registerEmbed(spec: {
    /** Unique in this plugin. */
    name: string;
    /** Whether this is a link for the embed. Links of any kind come here. */
    match(url: string): boolean;
    /**
     * The address for the frame. It must be https, without a user name, and
     * neither in a local network nor of AFFiNE itself. Otherwise, and for
     * undefined, the block says that it cannot show the link.
     *
     * Notes keep the address. It stays valid while its origin is the same as
     * that of the address you return now.
     */
    src(url: string): string | undefined;
    /** What the page in the frame may use. The sandbox is up to the host. */
    allow?: (
      | "autoplay"
      | "clipboard-write"
      | "encrypted-media"
      | "fullscreen"
      | "picture-in-picture"
    )[];
    /** The size on a canvas, in pixels. In a note, the frame is as wide as the text. */
    width?: number;
    height?: number;
  }): void;
  /**
   * Shows attached files of a type inside the note. The user picks "Embed view"
   * for the attachment. Without the plugin, its card is back.
   *
   * Requires notes.read. Native image, PDF, audio and video handlers have priority.
   * For file-viewer-selection, exact MIME precedes the longest filename suffix.
   * Ties use the fully qualified name. Losing read access aborts the mount.
   */
  registerFileViewer(
    spec: {
      /** Unique in this plugin. */
      name: string;
      /** Larger files keep their card. The app has a limit of its own too. */
      maxBytes: number;
      mount: Mount<FileViewerProps>;
    } & (
      | { mimeTypes: string[]; extensions?: string[] }
      /** Without a dot, such as "csv". Many files have no useful type. */
      | { mimeTypes?: string[]; extensions: string[] }
    ),
  ): void;
  /**
   * Adds a type of column for every database. The feature `"database-types"`
   * says whether the host has this and `registerDatabaseView`.
   */
  registerDatabaseColumn<T extends Json>(spec: DatabaseColumnSpec<T>): void;
  /** Adds a type of view, such as a gallery or a calendar. */
  registerDatabaseView(spec: DatabaseViewSpec): void;
}
/**
 * Blocks and inline fields registered by this plugin. Writing needs the note to
 * be open in an editor. `moveBlock` and `deleteBlock` take custom blocks too.
 */
export interface DocCustomBlocks {
  /**
   * Inserts a block in one step and returns its ID. A string as position means
   * after that block.
   */
  insertCustomBlock(block: CustomBlock, at?: string | BlockPosition): string;
  /**
   * The content of a block that this plugin registered, or undefined for any
   * other. Throws `invalid` if a stored field does not match the spec, as an
   * outdated version or another program can leave it.
   */
  customBlock<P extends CustomProperties = CustomProperties>(
    id: string,
  ): CustomBlock<P> | undefined;
  /** As customBlock, but tells what is wrong instead of throwing. */
  readCustomBlock<P extends CustomProperties = CustomProperties>(
    id: string,
  ): CustomBlockState<P> | undefined;
  /**
   * Changes the text and fields that you name, and leaves the rest as it is.
   * Text is edited as setText does, so concurrent edits elsewhere in it survive.
   *
   * With `expected`, a block from customBlock(), it throws `stale` if anything
   * in the block changed since. Pass it when the new values depend on what the
   * user saw. A read and an update in the same `transact` need no `expected`.
   *
   * The call throws `invalid` if fields that you do not name cannot be read.
   * `replaceInvalid` replaces such fields with their defaults. This is a repair
   * that loses their stored values, so ask the user first. One Undo takes it
   * back.
   *
   * ```ts
   * const state = doc.readCustomBlock(id);
   * if (state?.status === "invalid") {
   *   doc.transact(() => doc.updateCustomBlock(id, {}, { replaceInvalid: true }));
   * }
   * ```
   */
  updateCustomBlock<P extends CustomProperties = CustomProperties>(
    id: string,
    patch: { flavour?: string; text?: string; props?: Partial<P> },
    options?:
      | { expected?: CustomBlock<P>; replaceInvalid?: boolean }
      | CustomBlock<P>,
  ): void;
  /** Inserts a token, or text with a mark. For text that exists, see setInline. */
  insertInline(
    id: string,
    offset: number,
    text: string,
    attributes: Record<string, string>,
  ): void;
  /**
   * Adds, changes or, with null, removes this plugin's own marks and token
   * fields in a range of text. Every other format stays. Returns the range
   * afterwards.
   *
   * - A mark applies to the whole range.
   * - A token needs exactly its own range, see `InlineProps.range`. A new value
   *   for its `name` changes the text too. `name: null` leaves the text without
   *   the token; to remove both, use `replaceText`.
   * - Text without a token becomes one if you give a value for the `name`. The
   *   token replaces that text.
   *
   * With `expected`, the text you think is there, it throws `stale` if there is
   * another one.
   */
  setInline(
    id: string,
    start: number,
    length: number,
    attributes: Record<string, string | null>,
    expected?: string,
  ): { start: number; length: number };
}
