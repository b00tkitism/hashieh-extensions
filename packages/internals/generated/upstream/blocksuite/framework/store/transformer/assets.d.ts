import type { BlockProps } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/index";
import type { BlobCRUD } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/transformer/type";
type AssetsManagerConfig = {
    blob: BlobCRUD;
};
export declare class AssetsManager {
    readonly uploadingAssetsMap: Map<string, {
        blob: Blob;
        abortController?: AbortController;
        mapInto: (blobId: string) => Partial<BlockProps>;
    }>;
    private readonly _assetsMap;
    private readonly _blob;
    private readonly _names;
    private readonly _pathBlobIdMap;
    constructor(options: AssetsManagerConfig);
    cleanup(): void;
    getAssets(): Map<string, Blob>;
    getPathBlobIdMap(): Map<string, string>;
    isEmpty(): boolean;
    readFromBlob(blobId: string): Promise<void>;
    writeToBlob(blobId: string): Promise<void>;
}
export {};
