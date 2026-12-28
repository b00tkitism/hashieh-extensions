import type { Store } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/store/index";
import type { BlockModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/block/block-model";
type PropsInDraft = 'version' | 'flavour' | 'role' | 'id' | 'keys' | 'text';
type ModelProps<Model> = Model extends BlockModel<infer U> ? U : never;
declare const draftModelSymbol: unique symbol;
export type DraftModel<Model extends BlockModel = BlockModel> = Pick<Model, PropsInDraft> & {
    children: DraftModel[];
    props: ModelProps<Model>;
    [draftModelSymbol]: true;
};
export declare function toDraftModel<Model extends BlockModel = BlockModel>(origin: Model): DraftModel<Model>;
/**
 * Put a block that is about to be copied into its mirror, so that clients
 * without its schema can read the copy too. See `Store.getMirror`.
 */
export declare function draftWithMirror(store: Store, draft: DraftModel): DraftModel;
export {};
