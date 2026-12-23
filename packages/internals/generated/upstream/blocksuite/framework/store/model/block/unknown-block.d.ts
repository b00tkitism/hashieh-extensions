import { BlockModel } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/model/block/block-model";
import type { BlockSchemaType } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/model/block/zod";
/**
 * Stands in for a block whose plugin is not installed, not approved or turned
 * off. It keeps the block's raw props, stored version and place in the tree, so
 * editing, copying and exporting around it lose nothing.
 *
 * It is never rendered. Its props belong to the absent plugin: read them only
 * to copy them, and use `Store.getNext`, `Store.getPrev`, `firstChild` and
 * `lastChild`, which skip it, to find a block the user can see.
 */
export declare class UnknownBlockModel extends BlockModel<Record<string, unknown>> {
    get isUnknown(): boolean;
    get text(): undefined;
    get version(): number;
}
/**
 * Only namespaced flavours belong to plugins. A missing `affine:` schema, or a
 * flavour without a namespace, stays an error.
 */
export declare function isPluginFlavour(flavour: string): boolean;
export declare function unknownBlockSchema(flavour: string): BlockSchemaType;
