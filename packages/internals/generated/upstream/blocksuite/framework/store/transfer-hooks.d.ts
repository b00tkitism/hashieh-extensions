import type { Doc } from 'yjs';
import type { BlockModel, Store } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/index";
import type { BlockSnapshot, DocSnapshot, TransformerMiddleware } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/transformer/index";
export declare const transferHooks: {
    beforeDelete: Set<(doc: Doc | null, id: string) => void>;
    beforeReplace: Set<(doc: Doc, oldId: string, newId: string, joined: boolean) => void>;
    beforeTextSplit: Set<(doc: Doc, id: string, index: number, length: number) => ((to: string) => void) | undefined>;
    afterCopy: Set<(doc: Doc, id: string, copyId: string) => void>;
    afterRebuild: Set<(doc: Doc, id: string, snapshot: BlockSnapshot, fromDoc?: string) => void>;
    writeFailed: Set<(doc: Doc, error: unknown) => void>;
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
/** Carry range metadata across a native split. An empty set adds no transaction. */
export declare function captureTextSplit(store: Store, id: string, index: number, length?: number): (to: string) => void;
/** A model, or this much of a block that has none until its transaction ends. */
type Replaced = Pick<BlockModel, 'id' | 'store'>;
/**
 * Delete blocks whose content already lives in block `newId`, and let
 * embedders carry their metadata over first. Use it instead of `deleteBlock`
 * when a block changes type, because the new type needs a new block ID.
 *
 * Nested blocks are deleted too by default, except the hidden blocks of absent
 * plugins: the user cannot see that they would be lost.
 */
export declare function deleteReplacedBlocks(models: Replaced | Replaced[], newId: string, options?: Parameters<Store['deleteBlock']>[1]): void;
/** Whether {@link deleteJoinedBlock} can keep every child of the block. */
export declare function canKeepChildren(model: BlockModel, target: BlockModel, bringChildrenTo: BlockModel): boolean;
/**
 * Delete a block whose text was just joined to block `targetId`. Metadata
 * follows the text. A block that was emptied first has nothing to hand over.
 *
 * A child that `bringChildrenTo` does not accept follows the text too. A
 * callout or a table accepts only lines, but a line can own a plugin's block.
 * The deletion is never refused: the text would then be there twice.
 */
export declare function deleteJoinedBlock(model: BlockModel, targetId: string, options?: Parameters<Store['deleteBlock']>[1]): void;
/**
 * Delete the blank line on which the user inserted block `newId`. The new block
 * takes its place, so metadata moves over. A line with nested blocks is not
 * blank, even if they are hidden blocks of an absent plugin, so it stays.
 */
export declare function deleteBlankLine(model: BlockModel, newId: string | undefined): void;
/**
 * Add a copy of a block next to it, and let embedders copy their metadata too.
 * Use it instead of `addBlock` for commands such as "Duplicate". Returns the
 * ID of the copy.
 */
export declare function addBlockCopy(model: BlockModel, props: Parameters<Store['addBlock']>[1], placement?: 'before' | 'after'): string | undefined;
export {};
