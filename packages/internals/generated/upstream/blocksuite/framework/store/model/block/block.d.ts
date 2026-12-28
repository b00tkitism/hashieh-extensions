import type { Schema } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/schema/index";
import type { Store } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/store/store";
import type { BlockOptions, YBlock } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/block/types";
export type BlockViewType = 'bypass' | 'display' | 'hidden';
export declare class Block {
    readonly schema: Schema;
    readonly yBlock: YBlock;
    readonly doc?: Store | undefined;
    readonly options: BlockOptions;
    private readonly _syncController;
    blockViewType: BlockViewType;
    get flavour(): string;
    get id(): string;
    get model(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/block/block-model").BlockModel<object>;
    get pop(): ((prop: string) => void) | ((prop: string) => void);
    get stash(): ((prop: string) => void) | ((prop: string) => void);
    get version(): number;
    constructor(schema: Schema, yBlock: YBlock, doc?: Store | undefined, options?: BlockOptions);
}
