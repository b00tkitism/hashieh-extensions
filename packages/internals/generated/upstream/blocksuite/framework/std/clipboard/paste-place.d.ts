import type { Store } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { TextSelection } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/selection/index";
/**
 * The transformer config with the `PastePlace` of a paste that does not follow
 * the selection.
 */
export declare const PASTE_PLACE = "pastePlace";
/**
 * Where a paste goes, while its content loads and the document changes. Text
 * keeps its block only while it is edited: Enter, a join and another block type
 * put it into another block, and delete it here.
 */
export declare class PastePlace {
    private readonly _store;
    private readonly _selection;
    private _parent?;
    private readonly _index?;
    /** The block with the text, which goes to other blocks with it. */
    private _line?;
    private _span;
    private _text;
    /** The paste goes behind the first of these that is left. */
    private _above;
    private _lost?;
    private _added;
    private _disposed;
    private get _blocks();
    constructor(_store: Store, _selection: TextSelection | null, _parent?: string | undefined, _index?: number | undefined);
    dispose(): void;
    /** Null if there is no text to paste into, or no longer. */
    get selection(): TextSelection | null;
    /** Where blocks go. */
    get position(): {
        parent?: string;
        index?: number;
    };
    private _yText;
    /** Remember the text and what is around it, for when it is deleted. */
    private _update;
    private readonly _onChange;
    private _collect;
    private _shift;
    /** Go to the block that got the deleted text. */
    private _followText;
}
