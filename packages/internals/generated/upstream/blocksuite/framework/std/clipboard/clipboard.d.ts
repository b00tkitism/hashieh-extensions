import type { BlockSnapshot, Slice, Store, TransformerMiddleware } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { LifeCycleWatcher } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/extension/index";
export declare class Clipboard extends LifeCycleWatcher {
    static key: string;
    protected get _adapters(): import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/clipboard/clipboard-adapter").ClipboardAdapterConfig[];
    private readonly _getDataByType;
    private readonly _getSnapshotByPriority;
    private _jobMiddlewares;
    copy: (slice: Slice) => Promise<void>;
    copySlice: (slice: Slice) => Promise<void>;
    duplicateSlice: (slice: Slice, doc: Store, parent?: string, index?: number, type?: string) => Promise<void>;
    paste: (event: ClipboardEvent, doc: Store, parent?: string, index?: number) => Promise<Slice | null | undefined>;
    /**
     * Paste files, without anything else that is on the clipboard. Do not make a
     * paste event for them: Firefox drops the data of events that a page creates.
     */
    pasteFiles: (files: File[], doc: Store, parent?: string, index?: number) => Promise<Slice | null>;
    pasteBlockSnapshot: (snapshot: BlockSnapshot, doc: Store, parent?: string, index?: number) => Promise<import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").BlockModel<object> | undefined>;
    unuse: (middleware: TransformerMiddleware) => void;
    use: (middleware: TransformerMiddleware) => void;
    get configs(): Map<string, string>;
    private _getClipboardItem;
    private _getJob;
    readFromClipboard(clipboardData: DataTransfer): any;
    sliceToSnapshot(slice: Slice): import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").SliceSnapshot | undefined;
    writeToClipboard(updateItems: <T extends Record<string, unknown>>(items: T) => Promise<T> | T): Promise<void>;
}
