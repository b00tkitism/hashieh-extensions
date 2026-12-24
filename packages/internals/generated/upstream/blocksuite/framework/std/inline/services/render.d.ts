import type { BaseTextAttributes } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { InlineEditor } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/inline-editor";
export declare class RenderService<TextAttributes extends BaseTextAttributes> {
    readonly editor: InlineEditor<TextAttributes>;
    private _pendingRemoteInlineRangeSync;
    /** The user changed the text, for example with a menu, and goes on in it. */
    private _changedByUser;
    private _carriageReturnValidationCounter;
    private _renderVersion;
    private readonly _syncRemoteInlineRange;
    private _stopWaiting;
    /** Until the user comes back, the page has a wrong selection in this line. */
    get isWaitingForUser(): boolean;
    /**
     * A line that is drawn again loses its place in the selection of the page.
     * To set that would also move the focus, so wait until the user comes back.
     */
    private readonly _syncOnReturn;
    private readonly _onYTextChange;
    mount: () => void;
    private _rendering;
    get rendering(): boolean;
    render: () => void;
    rerenderWholeEditor: () => void;
    waitForUpdate: () => Promise<void>;
    constructor(editor: InlineEditor<TextAttributes>);
}
