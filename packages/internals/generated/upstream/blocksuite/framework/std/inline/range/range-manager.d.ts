import { LifeCycleWatcher } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/extension/index";
import { TextSelection } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/selection/index";
import type { BlockComponent } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/element/block-component";
import { RangeBinding } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/range/range-binding";
/**
 * CRUD for Range and TextSelection
 */
export declare class RangeManager extends LifeCycleWatcher {
    static readonly key = "rangeManager";
    binding: RangeBinding | null;
    get value(): Range | null | undefined;
    /** Whether the user selected `value` from its end to its start. */
    get isReversed(): boolean;
    private _isRangeSyncExcluded;
    clear(): void;
    getClosestBlock(node: Node): BlockComponent<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").BlockModel<object>, import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockService, string> | null;
    getClosestInlineEditor(node: Node): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/inline-editor").InlineEditor<{
        bold?: true | null | undefined;
        italic?: true | null | undefined;
        underline?: true | null | undefined;
        strike?: true | null | undefined;
        code?: true | null | undefined;
        link?: string | null | undefined;
    }> | null;
    /**
     * @example
     * aaa
     *   b[bb
     *     ccc
     * ddd
     *   ee]e
     *
     * all mode: [aaa, bbb, ccc, ddd, eee]
     * flat mode: [bbb, ccc, ddd, eee]
     * highest mode: [bbb, ddd]
     *
     * match function will be evaluated before filtering using mode
     */
    getSelectedBlockComponentsByRange(range: Range, options?: {
        match?: (el: BlockComponent) => boolean;
        mode?: 'all' | 'flat' | 'highest';
    }): BlockComponent[];
    mounted(): void;
    queryInlineEditorByPath(path: string): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/inline-editor").InlineEditor<{
        bold?: true | null | undefined;
        italic?: true | null | undefined;
        underline?: true | null | undefined;
        strike?: true | null | undefined;
        code?: true | null | undefined;
        link?: string | null | undefined;
    }> | null;
    rangeToTextSelection(range: Range, reverse?: boolean): TextSelection | null;
    set(range: Range, reverse?: boolean): void;
    syncRangeToTextSelection(range: Range, isRangeReversed: boolean): void;
    syncTextSelectionToRange(selection: TextSelection): void;
    textSelectionToRange(selection: TextSelection): Range | null;
}
