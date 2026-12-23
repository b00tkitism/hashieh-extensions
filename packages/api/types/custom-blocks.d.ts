import type { Mount } from "./mount.js";

export type CustomProperties = Record<string, string | number | boolean>;
export interface CustomBlock {
  flavour: string;
  /** Plain text for stock AFFiNE, export and disabled views. */
  text: string;
  props: CustomProperties;
}
/** Only available inside synchronous configure(). Views may mount before activation. */
export interface ConfigureHost {
  registerBlock(spec: {
    flavour: string;
    version: number;
    /** Flat scalar schema. The text fallback is supplied by the host. */
    defaults: CustomProperties;
    /** Keep original stored names/types across a rename or type
     * change. Both transforms must be pure, synchronous and lossless. The
     * host checks both directions before writing. No writes on view mount. */
    storage?: {
      defaults: CustomProperties;
      decode(stored: Readonly<CustomProperties>): CustomProperties;
      encode(current: Readonly<CustomProperties>): CustomProperties;
    };
    /**
     * Shows the block. Return an `update`, or use mountReact or mountLit, so
     * that an edit keeps the focus and state of the card. A field that saves
     * as the user types gets its own edit back; leave the field alone while it
     * has focus.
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
      CustomBlock & { id: string; docId: string; readonly: boolean }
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
/** Blocks and inline fields registered by this plugin. */
export interface DocCustomBlocks {
  /** Inserts a readable paragraph and its custom child in one transaction. */
  insertCustomBlock(block: CustomBlock, after?: string): string;
  /** Current logical fields of a registered, plugin-owned block. */
  customBlock(id: string): CustomBlock | undefined;
  /** Preserve an independently edited fallback paragraph. Pass the snapshot
   * from customBlock() to reject a stale edit. Text is edited as setText does,
   * so concurrent edits elsewhere in it survive. */
  updateCustomBlock(
    id: string,
    block: CustomBlock,
    expected?: CustomBlock,
  ): void;
  insertInline(
    id: string,
    offset: number,
    text: string,
    attributes: Record<string, string>,
  ): void;
}
