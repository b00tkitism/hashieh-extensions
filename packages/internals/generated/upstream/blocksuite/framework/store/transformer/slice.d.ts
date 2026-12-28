import { BlockModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/block/block-model";
import { type DraftModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/block/draft";
import type { Store } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/store/store";
type SliceData = {
    content: DraftModel[];
    workspaceId: string;
    pageId: string;
};
export declare class Slice {
    readonly data: SliceData;
    get content(): DraftModel[];
    get docId(): string;
    get workspaceId(): string;
    constructor(data: SliceData);
    static fromModels(doc: Store, models: DraftModel[] | BlockModel[]): Slice;
}
export {};
