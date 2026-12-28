import type * as Y from 'yjs';
import type { Store, StoreOptions, YBlock } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/index";
import type { AwarenessStore } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/yjs/index";
import type { Workspace } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/extension/workspace/workspace";
import type { DocMeta } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/extension/workspace/workspace-meta";
export type GetStoreOptions = Omit<StoreOptions, 'schema' | 'doc'>;
export type RemoveStoreOptions = Pick<StoreOptions, 'query' | 'id' | 'readonly'>;
export interface Doc {
    readonly id: string;
    get meta(): DocMeta | undefined;
    remove(): void;
    load(initFn?: () => void): void;
    get ready(): boolean;
    dispose(): void;
    clear(): void;
    getStore(options?: GetStoreOptions): Store;
    removeStore(options: RemoveStoreOptions): void;
    get loaded(): boolean;
    get awarenessStore(): AwarenessStore;
    get workspace(): Workspace;
    get rootDoc(): Y.Doc;
    get spaceDoc(): Y.Doc;
    get yBlocks(): Y.Map<YBlock>;
}
export declare const DocIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<Doc> & (<U extends Doc = Doc>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
