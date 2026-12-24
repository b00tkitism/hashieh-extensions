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
    private _isStepWithin;
    /** Whether a field that keeps the focus goes a step back or forward now. */
    get isStepWithin(): boolean;
    constructor(store: Store);
    undo(): void;
    redo(): void;
    /**
     * Undo or redo the last step from a field that has the focus. A step that
     * changed anything outside of `types`, or that added or removed an object,
     * stays: the user would not see it, or would lose the field itself.
     */
    stepWithin(what: 'undo' | 'redo', types: Y.AbstractType<any>[]): void;
    private _isWithin;
    /** Whether an item is in one of the types, or was before Undo restored it. */
    private _isInside;
    private readonly _updateCanUndoRedoSignals;
    get canRedo(): boolean;
    get canUndo(): boolean;
    get canRedo$(): import("@preact/signals-core").Signal<boolean>;
    get canUndo$(): import("@preact/signals-core").Signal<boolean>;
    get undoManager(): Y.UndoManager;
    loaded(): void;
    private readonly _historyObserver;
    disposed(): void;
}
