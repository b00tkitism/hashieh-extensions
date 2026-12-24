import { Subject } from 'rxjs';
import * as Y from 'yjs';
import type { Store } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/model/index";
import { StoreExtension } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/extension/store-extension";
export declare class HistoryExtension extends StoreExtension {
    static readonly key = "history";
    private readonly _history;
    private readonly _canRedo;
    private readonly _canUndo;
    readonly onUpdated: Subject<void>;
    constructor(store: Store);
    undo(): void;
    redo(): void;
    private readonly _updateCanUndoRedoSignals;
    get canRedo(): boolean;
    get canUndo(): boolean;
    get canRedo$(): import("@preact/signals-core").Signal<boolean>;
    get canUndo$(): import("@preact/signals-core").Signal<boolean>;
    get undoManager(): Y.UndoManager;
    private readonly _beforeObservers;
    loaded(): void;
    private readonly _historyObserver;
    disposed(): void;
}
