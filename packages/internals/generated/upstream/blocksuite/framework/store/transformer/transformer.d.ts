import { BlockModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/block/block-model";
import { type DraftModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/block/draft";
import type { Store } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/store/store";
import type { Schema } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/schema/schema";
import { AssetsManager } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/transformer/assets";
import type { TransformerMiddleware } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/transformer/middleware";
import { Slice } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/transformer/slice";
import type { BlobCRUD, BlockSnapshot, DocCRUD, DocSnapshot, SliceSnapshot } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/transformer/type";
export type TransformerOptions = {
    schema: Schema;
    blobCRUD: BlobCRUD;
    docCRUD: DocCRUD;
    middlewares?: TransformerMiddleware[];
};
export declare class Transformer {
    private readonly _adapterConfigs;
    private readonly _transformerConfigs;
    private readonly _assetsManager;
    private readonly _schema;
    private readonly _docCRUD;
    private readonly _disposables;
    /**
     * Flavours of snapshot blocks that could not be converted. An import leaves
     * these blocks out, so tell the user about them.
     */
    readonly skipped: Set<string>;
    private readonly _slots;
    blockToSnapshot: (model: DraftModel | BlockModel) => BlockSnapshot | undefined;
    docToSnapshot: (doc: Store) => DocSnapshot | undefined;
    sliceToSnapshot: (slice: Slice) => SliceSnapshot | undefined;
    snapshotToBlock: (snapshot: BlockSnapshot, doc: Store, parent?: string, index?: number) => Promise<BlockModel | undefined>;
    snapshotToDoc: (snapshot: DocSnapshot, options?: {
        replaceExisting?: boolean;
    }) => Promise<Store | undefined>;
    snapshotToModelData: (snapshot: BlockSnapshot) => Promise<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/transformer/base").SnapshotNode<object> | undefined>;
    snapshotToSlice: (snapshot: SliceSnapshot, doc: Store, parent?: string, index?: number) => Promise<Slice | undefined>;
    walk: (snapshot: DocSnapshot, callback: (block: BlockSnapshot) => void) => void;
    get adapterConfigs(): Map<string, string>;
    get assets(): Map<string, Blob>;
    get assetsManager(): AssetsManager;
    get schema(): Schema;
    get docCRUD(): DocCRUD;
    constructor({ blobCRUD, schema, docCRUD, middlewares, }: TransformerOptions);
    private _blockToSnapshot;
    private _convertFlatSnapshots;
    private _convertSnapshotToDraftModel;
    private _exportDocMeta;
    private _flattenSnapshot;
    private _getSchema;
    private _getTransformer;
    /**
     * A block can be selected without the line that it is nested in. If it fits
     * only in a line, such as some plugin blocks, it comes in an empty one. If it
     * fits only in another block of its plugin, the rest comes without it. So
     * does a native block, but alone it fails: its text may still fit. If a line
     * was `merged` before it, a second try would paste that line again.
     */
    private _holdRejected;
    /**
     * Other formats nest blocks that do not fit in each other here, such as a
     * table in a list item of a web page. They come behind the outermost block.
     */
    private _liftMisplaced;
    private _insertBlockTree;
    private _rebuildBlockTree;
    private _snapshotToBlock;
    private _triggerBeforeImportEvent;
    reset(): void;
    [Symbol.dispose](): void;
}
