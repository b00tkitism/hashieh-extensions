import type { Doc } from 'yjs';
import type { DocSnapshot, TransformerMiddleware } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/transformer/index";
export declare const transferHooks: {
    beforeDelete: Set<(doc: Doc | null, id: string) => void>;
    snapshots: Set<TransformerMiddleware>;
    archiveNotices: Map<string, (docs: readonly DocSnapshot[], generateId: () => string) => DocSnapshot | undefined>;
};
