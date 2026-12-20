import type { BlockModel } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/model/block/block-model";
type PropsInDraft = 'version' | 'flavour' | 'role' | 'id' | 'keys' | 'text';
type ModelProps<Model> = Model extends BlockModel<infer U> ? U : never;
declare const draftModelSymbol: unique symbol;
export type DraftModel<Model extends BlockModel = BlockModel> = Pick<Model, PropsInDraft> & {
    children: DraftModel[];
    props: ModelProps<Model>;
    [draftModelSymbol]: true;
};
export declare function toDraftModel<Model extends BlockModel = BlockModel>(origin: Model): DraftModel<Model>;
export {};
