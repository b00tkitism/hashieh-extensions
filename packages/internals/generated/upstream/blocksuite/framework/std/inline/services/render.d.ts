import type { BaseTextAttributes } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { InlineEditor } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/inline-editor";
export declare class RenderService<TextAttributes extends BaseTextAttributes> {
    readonly editor: InlineEditor<TextAttributes>;
    private _pendingRemoteInlineRangeSync;
    /** The user changed the text, for example with a menu, and goes on in it. */
    private _changedByUser;
    private _carriageReturnValidationCounter;
    private _renderVersion;
    private readonly _syncRemoteInlineRange;
    private readonly _onYTextChange;
    mount: () => void;
    private _rendering;
    get rendering(): boolean;
    render: () => void;
    rerenderWholeEditor: () => void;
    waitForUpdate: () => Promise<void>;
    constructor(editor: InlineEditor<TextAttributes>);
}
