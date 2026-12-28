import { EditorHost } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/index";
import type { RangeManager } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/range/range-manager";
/**
 * Two-way binding between native range and text selection
 *
 * Only an action of the user in the editor moves the focus or the caret. When
 * anything else happens, such as an edit by another client or by an embedder,
 * the focused element keeps the focus, and both ends of the selection stay
 * between the same characters. While the focus is elsewhere, the editor only
 * remembers what is selected. It shows that when the focus returns.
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
    /** What is selected, in terms of the characters around it. */
    private _ends;
    private readonly _textOf;
    private readonly _rememberEnds;
    /** Move the selection with its text, if nobody else does. */
    private readonly _followText;
    /** Show the selection again if the block has an end of it. */
    showSelection(blockId: string): void;
    /** Whether the page has the selection of the editor, or a newer one. */
    get isShown(): boolean;
    /** Set while the focus is not in a text of this editor. */
    private _away;
    private _isInText;
    private readonly _onFocusOut;
    private readonly _onFocusIn;
    isComposing: boolean;
    private _leavesCaret;
    /** Change the selection, but not the caret of a user who types in a field. */
    leaveCaret(change: () => void): void;
    get host(): EditorHost;
    get rangeManager(): RangeManager;
    get selectionManager(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").StoreSelectionExtension;
    constructor(manager: RangeManager);
}
