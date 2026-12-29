import type { BlockSnapshot, Slice, Store, TransformerMiddleware } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { LifeCycleWatcher } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/extension/index";
export declare class Clipboard extends LifeCycleWatcher {
    static key: string;
    protected get _adapters(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/clipboard/clipboard-adapter").ClipboardAdapterConfig[];
    private readonly _getDataByType;
    private readonly _getSnapshotByPriority;
    private _jobMiddlewares;
    /** What `follow` waits for, while it starts a paste. */
    private _followed?;
    copy: (slice: Slice) => Promise<void>;
    copySlice: (slice: Slice) => Promise<void>;
    duplicateSlice: (slice: Slice, doc: Store, parent?: string, index?: number, type?: string) => Promise<void>;
    /**
     * Run `start`, which sends a paste or a drop to the editor, and wait for its
     * result. What it pastes goes to the place that is selected then, also if
     * something else is selected or the text is edited before the content is
     * ready. The caret then stays with the new selection.
     */
    follow: (start: () => void) => Promise<void>;
    /** Let `follow` wait for something that a paste or a drop has started. */
    track: <T>(work: Promise<T>) => Promise<T>;
    /** Run `paste` with the place that is selected now, if `follow` started it. */
    private readonly _placed;
    paste: (event: ClipboardEvent, doc: Store, parent?: string, index?: number) => Promise<Slice | null | undefined>;
    private readonly _paste;
    /**
     * Paste files, without anything else that is on the clipboard. Do not make a
     * paste event for them: Firefox drops the data of events that a page creates.
     */
    pasteFiles: (files: File[], doc: Store, parent?: string, index?: number) => Promise<Slice | null>;
    pasteBlockSnapshot: (snapshot: BlockSnapshot, doc: Store, parent?: string, index?: number) => Promise<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").BlockModel<object> | undefined>;
    unuse: (middleware: TransformerMiddleware) => void;
    use: (middleware: TransformerMiddleware) => void;
    get configs(): Map<string, string>;
    private _getClipboardItem;
    private _getJob;
    readFromClipboard(clipboardData: DataTransfer): any;
    sliceToSnapshot(slice: Slice): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").SliceSnapshot | undefined;
    static compressSnapshot(json: string): string;
    /** Wrap a compressed native snapshot without touching the clipboard. */
    static snapshotHTML(snapshot: string, innerHTML: string): string;
    writeToClipboard(updateItems: <T extends Record<string, unknown>>(items: T) => Promise<T> | T): Promise<void>;
}
