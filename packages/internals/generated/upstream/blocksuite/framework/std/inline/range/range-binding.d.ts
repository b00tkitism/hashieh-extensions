import { EditorHost } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/view/index";
import type { RangeManager } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/range/range-manager";
/**
 * Two-way binding between native range and text selection
 */
export declare class RangeBinding {
    manager: RangeManager;
    private _compositionStartCallback;
    private readonly _computePath;
    /** Delete the other blocks of a range after the first took over their text. */
    private readonly _deleteJoinedBlocks;
    private readonly _onBeforeInput;
    private readonly _onCompositionEnd;
    private readonly _onCompositionStart;
    private readonly _onNativeSelectionChanged;
    private readonly _onStdSelectionChanged;
    private _prevTextSelection;
    isComposing: boolean;
    private _leavesCaret;
    /** Change the selection, but not the caret of a user who types in a field. */
    leaveCaret(change: () => void): void;
    get host(): EditorHost;
    get rangeManager(): RangeManager;
    get selectionManager(): import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").StoreSelectionExtension;
    constructor(manager: RangeManager);
}
