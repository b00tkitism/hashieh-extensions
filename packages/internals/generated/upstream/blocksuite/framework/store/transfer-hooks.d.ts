import type { Doc } from 'yjs';
import type { BlockModel, Store } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/model/index";
import type { BlockSnapshot, DocSnapshot, TransformerMiddleware } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/transformer/index";
export declare const transferHooks: {
    beforeDelete: Set<(doc: Doc | null, id: string) => void>;
    beforeReplace: Set<(doc: Doc, oldId: string, newId: string) => void>;
    afterCopy: Set<(doc: Doc, id: string, copyId: string) => void>;
    afterRebuild: Set<(doc: Doc, id: string, snapshot: BlockSnapshot) => void>;
    snapshots: Set<TransformerMiddleware>;
    archiveNotices: Map<string, (docs: readonly DocSnapshot[], generateId: () => string) => DocSnapshot | undefined>;
    archiveData: Map<string, {
        save(root: Doc): {
            data: unknown;
            blobs: string[];
        } | undefined;
        restore(root: Doc, data: unknown, ids: ReadonlyMap<string, string>): {
            id: string;
            type?: string;
        }[];
    }>;
};
/**
 * Delete blocks whose content already lives in block `newId`, and let
 * embedders carry their metadata over first. Use it instead of `deleteBlock`
 * when a block changes type, because the new type needs a new block ID.
 */
export declare function deleteReplacedBlocks(models: BlockModel | BlockModel[], newId: string, options?: Parameters<Store['deleteBlock']>[1]): void;
/**
 * Delete a block whose text was just joined to block `targetId`. Metadata
 * follows the text. A block that was emptied first has nothing to hand over.
 */
export declare function deleteJoinedBlock(model: BlockModel, targetId: string, options?: Parameters<Store['deleteBlock']>[1]): void;
/**
 * Add a copy of a block next to it, and let embedders copy their metadata too.
 * Use it instead of `addBlock` for commands such as "Duplicate". Returns the
 * ID of the copy.
 */
export declare function addBlockCopy(model: BlockModel, props: Parameters<Store['addBlock']>[1], placement?: 'before' | 'after'): string | undefined;
