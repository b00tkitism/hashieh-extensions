import type { BaseTextAttributes } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { InlineEditor } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/inline-editor";
type AndroidIMEInputType = 'deleteContentBackward' | 'deleteContentForward';
type AndroidIMEInputDetail = {
    inputType?: AndroidIMEInputType;
    handled?: boolean;
};
declare global {
    interface HTMLElementEventMap {
        'affine-android-ime-input': CustomEvent<AndroidIMEInputDetail>;
    }
}
export declare class EventService<TextAttributes extends BaseTextAttributes> {
    readonly editor: InlineEditor<TextAttributes>;
    private _composition;
    private _pendingAndroidInput;
    private readonly _dispatchAndroidBoundaryKeydown;
    private readonly _finishAndroidComposingSession;
    private readonly _finishAndroidBeforeInput;
    private readonly _getTargetInlineRange;
    private readonly _getClosestInlineRoot;
    private readonly _isRangeCompletelyInRoot;
    private readonly _onBeforeInput;
    private readonly _onAndroidBeforeInput;
    private readonly _applyBeforeInput;
    private readonly _onAndroidIMEInput;
    private readonly _onClick;
    private readonly _ownsCompositionEvent;
    private readonly _clearComposition;
    private readonly _compositionCaret;
    private readonly _onCompositionEnd;
    private readonly _commitComposition;
    private readonly _onCompositionStart;
    private readonly _onCompositionUpdate;
    private readonly _onKeyDown;
    private readonly _onSelectionChange;
    /** Whether the focus has left the editor or title with this text. */
    private _isAway;
    /** See the rule in `RangeBinding`, which does this for the text of blocks. */
    private readonly _onFocusIn;
    mount: () => void;
    get isComposing(): boolean;
    constructor(editor: InlineEditor<TextAttributes>);
}
export {};
