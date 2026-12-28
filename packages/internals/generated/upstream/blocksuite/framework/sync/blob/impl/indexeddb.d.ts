import type { BlobSource } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/sync/blob/source";
export declare class IndexedDBBlobSource implements BlobSource {
    readonly name: string;
    readonly mimeTypeStore: import("idb-keyval").UseStore;
    readonly: boolean;
    readonly store: import("idb-keyval").UseStore;
    constructor(name: string);
    delete(key: string): Promise<void>;
    get(key: string): Promise<Blob | null>;
    list(): Promise<string[]>;
    set(key: string, value: Blob): Promise<string>;
}
