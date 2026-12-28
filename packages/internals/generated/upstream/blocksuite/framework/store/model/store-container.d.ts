import type { Doc, GetStoreOptions, RemoveStoreOptions } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/extension/index";
import { Store } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/store/index";
export declare class StoreContainer {
    readonly doc: Doc;
    private readonly _storeMap;
    constructor(doc: Doc);
    getStore: ({ readonly, query, provider, extensions, id, }?: GetStoreOptions) => Store;
    removeStore: ({ readonly, query, id }: RemoveStoreOptions) => void;
    private readonly _getQueryKey;
    private _getReadonlyKey;
}
