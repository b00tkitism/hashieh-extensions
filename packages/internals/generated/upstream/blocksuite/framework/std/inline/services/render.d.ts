import type { BaseTextAttributes } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { InlineEditor } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/inline-editor";
export declare class RenderService<TextAttributes extends BaseTextAttributes> {
    readonly editor: InlineEditor<TextAttributes>;
    private _pendingRemoteInlineRangeSync;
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
