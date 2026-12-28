import { Subject } from 'rxjs';
import * as Y from 'yjs';
import type { Store } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/index";
import { StoreExtension } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/extension/store-extension";
/** The key in `stackItem.meta` for what is taken back before Undo or Redo. */
export declare const derivedStep = "derived-step";
export declare class HistoryExtension extends StoreExtension {
    static readonly key = "history";
    private readonly _history;
    private readonly _canRedo;
    private readonly _canUndo;
    readonly onUpdated: Subject<void>;
    /** The entry of the transaction that ends now. */
    private _captured;
    /**
     * What has followed from the last Undo or Redo. The next one takes it back
     * first, because the steps know only what they have left themselves. A new step
     * of the user takes it along.
     */
    private _followed;
    /** The empty texts of `placeText` since the last Undo or Redo. */
    private _placed;
    /** Who made the last change. Without a value it was another person. */
    private _cause;
    /** Whether Undo or Redo changes the note now. */
    get isRestoring(): boolean;
    /**
     * Whether the user made the last change, and neither Undo or Redo nor another
     * person. What an action has brought along must not come again with them.
     */
    get isAfterAction(): boolean;
    constructor(store: Store);
    /**
     * Run `fn`, which writes what follows from the note itself, such as a measured
     * height. That is no step of the user. It becomes a part of the step that it
     * follows from, or is taken back before the next Undo or Redo if it follows from
     * one of these.
     *
     * @param isOfUser Whether it follows from what the user did, even if another
     * person has made the last change. Otherwise it then is in no step.
     */
    transactDerived(fn: () => void, isOfUser?: boolean): void;
    /**
     * Run `write`, which sets `text`, an empty one that an editor needs to open. It
     * is no step, and it stays when Undo takes back what the user types into it.
     */
    placeText(text: Y.Text, write: () => void): void;
    private _writeDerived;
    private readonly _afterTransaction;
    /** The texts for an editor were there before the user typed, so after `before`. */
    private _includePlaced;
    private _includeDerived;
    /** Make a change a part of `entry`. */
    private _include;
    /** Yjs would free what Undo has to restore. */
    private _keep;
    /** Leave only what the steps know, before one of them is undone or repeated. */
    private _takeBackDerived;
    /** Undo an entry that is in no stack. Returns the one that repeats it. */
    private _undoAlone;
    undo(): void;
    redo(): void;
    private readonly _updateCanUndoRedoSignals;
    get canRedo(): boolean;
    get canUndo(): boolean;
    get canRedo$(): import("@preact/signals-core").Signal<boolean>;
    get canUndo$(): import("@preact/signals-core").Signal<boolean>;
    get undoManager(): Y.UndoManager;
    loaded(): void;
    private readonly _onCaptured;
    private readonly _onCleared;
    private readonly _historyObserver;
    disposed(): void;
}
