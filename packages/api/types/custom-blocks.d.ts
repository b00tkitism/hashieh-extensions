import type { Json } from "./common.js";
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
   * more than white space.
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
 * the whole of it, so nothing lands between the two.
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
/** Only available inside synchronous configure(). Views may mount before activation. */
export interface ConfigureHost {
  /**
   * Adds a block type. The host gives each block what native blocks have: a
   * click or an arrow key selects it, Backspace, Delete, cut, copy, paste,
   * moving and dragging work on it, and its toolbar has Copy, Duplicate, Delete
   * and the commands whose `editor.flavours` name it.
   *
   * A click on a control, such as a button, a field, a link or anything with a
   * `tabindex`, does not select the block. For another element, call
   * `preventDefault()` on the `click` event.
   */
  registerBlock<P extends CustomProperties>(spec: {
    flavour: string;
    version: number;
    /** What the block is, such as "Flashcard", for screen readers. They read
     * the text of the block as its name. */
    label?: string;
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
     * Data that changes often, or is not a flat scalar, belongs in
     * `doc.records` with `doc.watchRecords`. The mount gets no context and can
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
      }
    >;
  }): void;
  registerInline(
    spec: { name: string } & (
      | { mark: string }
      | {
          fields?: string[];
          /** Only complete tokens, prefix + value + suffix, become interactive. */
          prefix: string;
          suffix: string;
          /**
           * Shows one token from its attributes. An edit in the same line can
           * give the view another token's attributes, so take every value from
           * the props in `update`.
           */
          mount: Mount<Record<string, string>>;
        }
    ),
  ): void;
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
  insertInline(
    id: string,
    offset: number,
    text: string,
    attributes: Record<string, string>,
  ): void;
}
