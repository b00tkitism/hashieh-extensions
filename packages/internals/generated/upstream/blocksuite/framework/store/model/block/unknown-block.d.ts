import { BlockModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/block/block-model";
import type { BlockSchemaType } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/block/zod";
/**
 * A block with a text that its view does not show, such as a fallback for
 * clients without that view. Commands that join, replace or delete the text of
 * a selected or neighbouring block must not consume it. Use the prop to read it.
 */
export declare class FallbackTextModel<Props extends object = Record<string, unknown>> extends BlockModel<Props> {
    get text(): undefined;
}
/** A block around the text of its parent. See `BlockModel.isFrame`. */
export declare class FrameBlockModel<Props extends object = Record<string, unknown>> extends FallbackTextModel<Props> {
    get isUnknown(): boolean;
    get isFrame(): boolean;
}
/**
 * Stands in for a block whose plugin is not installed, not approved or turned
 * off. It keeps the block's raw props, stored version and place in the tree, so
 * editing, copying and exporting around it lose nothing.
 *
 * It is never rendered. Its props belong to the absent plugin: read them only
 * to copy them, and use `Store.getNext`, `Store.getPrev`, `firstChild` and
 * `lastChild`, which skip it, to find a block the user can see.
 */
export declare class UnknownBlockModel extends FallbackTextModel {
    get isUnknown(): boolean;
    get version(): number;
}
/**
 * Only namespaced flavours belong to plugins. A missing `affine:` schema, or a
 * flavour without a namespace, stays an error.
 */
export declare function isPluginFlavour(flavour: string): boolean;
export declare function unknownBlockSchema(flavour: string): BlockSchemaType;
