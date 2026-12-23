import { DisposableGroup } from "@affine-ext/internals/generated/upstream/blocksuite/framework/global/disposable/index";
import type { BaseTextAttributes, DeltaInsert } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { type Signal } from '@preact/signals-core';
import { type TemplateResult } from 'lit';
import { Subject } from 'rxjs';
import type * as Y from 'yjs';
import type { VLine } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/components/v-line";
import { InlineHookService } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/services/hook";
import { AttributeService, DeltaService, EventService, RangeService } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/services/index";
import { RenderService } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/services/render";
import { InlineTextService } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/services/text";
import type { InlineRange } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/types";
import { nativePointToTextPoint, textPointToDomPoint } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/utils/index";
import { getTextNodesFromElement } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/utils/text";
export type InlineRootElement<T extends BaseTextAttributes = BaseTextAttributes> = HTMLElement & {
    inlineEditor: InlineEditor<T>;
};
export interface InlineRangeProvider {
    inlineRange$: Signal<InlineRange | null>;
    /**
     * @param leaveCaret - Only remember the range, because the user types in
     * another field.
     */
    setInlineRange(inlineRange: InlineRange | null, leaveCaret?: boolean): void;
}
export declare class InlineEditor<TextAttributes extends BaseTextAttributes = BaseTextAttributes> {
    static getTextNodesFromElement: typeof getTextNodesFromElement;
    static nativePointToTextPoint: typeof nativePointToTextPoint;
    static textPointToDomPoint: typeof textPointToDomPoint;
    readonly disposables: DisposableGroup;
    readonly attributeService: AttributeService<TextAttributes>;
    getFormat: (inlineRange: InlineRange, loose?: boolean) => TextAttributes;
    normalizeAttributes: (textAttributes?: TextAttributes | undefined) => TextAttributes | undefined;
    resetMarks: () => void;
    setAttributeRenderer: (renderer: import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/types").AttributeRenderer<TextAttributes>) => void;
    setAttributeSchema: (schema: import("zod").ZodType<TextAttributes, import("zod").ZodTypeDef, unknown>) => void;
    setMarks: (marks: TextAttributes) => void;
    get marks(): TextAttributes | null;
    readonly textService: InlineTextService<TextAttributes>;
    deleteText: (inlineRange: InlineRange) => void;
    formatText: (inlineRange: InlineRange, attributes: TextAttributes, options?: {
        match?: (delta: DeltaInsert, deltaInlineRange: InlineRange) => boolean;
        mode?: 'replace' | 'merge';
        withoutTransact?: boolean;
    }) => void;
    insertLineBreak: (inlineRange: InlineRange) => void;
    insertText: (inlineRange: InlineRange, text: string, attributes?: TextAttributes) => void;
    resetText: (inlineRange: InlineRange) => void;
    setText: (text: string, attributes?: TextAttributes) => void;
    readonly deltaService: DeltaService<TextAttributes>;
    getDeltaByRangeIndex: (rangeIndex: number) => DeltaInsert<TextAttributes> | null;
    getDeltasByInlineRange: (inlineRange: InlineRange) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/types").DeltaEntry<TextAttributes>[];
    mapDeltasInInlineRange: <Result>(inlineRange: InlineRange, callback: (delta: DeltaInsert<TextAttributes>, rangeIndex: number, deltaIndex: number) => Result) => Result[];
    get embedDeltas(): DeltaInsert<TextAttributes>[];
    readonly rangeService: RangeService<TextAttributes>;
    focusEnd: () => void;
    focusIndex: (index: number) => void;
    focusStart: () => void;
    getInlineRangeFromElement: (element: Element) => InlineRange | null;
    isFirstLine: (inlineRange: InlineRange | null) => boolean;
    isLastLine: (inlineRange: InlineRange | null) => boolean;
    isValidInlineRange: (inlineRange: InlineRange | null) => boolean;
    selectAll: () => void;
    syncInlineRange: (inlineRange?: InlineRange | null) => void;
    toDomRange: (inlineRange: InlineRange) => Range | null;
    toInlineRange: (range: Range) => InlineRange | null;
    getLine: (rangeIndex: InlineRange['index']) => {
        line: VLine;
        lineIndex: number;
        rangeIndexRelatedToLine: number;
    } | null;
    getNativeRange: () => Range | null;
    getNativeSelection: () => Selection | null;
    getTextPoint: (rangeIndex: InlineRange['index']) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/types").TextPoint | null;
    get lastStartRelativePosition(): Y.RelativePosition | null;
    get lastEndRelativePosition(): Y.RelativePosition | null;
    readonly eventService: EventService<TextAttributes>;
    get isComposing(): boolean;
    readonly renderService: RenderService<TextAttributes>;
    waitForUpdate: () => Promise<void>;
    rerenderWholeEditor: () => void;
    render: () => void;
    get rendering(): boolean;
    readonly hooksService: InlineHookService<TextAttributes>;
    get hooks(): {
        beforeinput?: ((props: import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/index").BeforeinputHookCtx<TextAttributes>) => void) | undefined;
        compositionEnd?: ((props: import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/index").CompositionEndHookCtx<TextAttributes>) => void) | undefined;
    };
    private _eventSource;
    get eventSource(): HTMLElement | null;
    private _isReadonly;
    get isReadonly(): boolean;
    private _mounted;
    get mounted(): boolean;
    private _rootElement;
    get rootElement(): InlineRootElement<TextAttributes> | null;
    private readonly _inlineRangeProviderOverride;
    get inlineRangeProviderOverride(): boolean;
    readonly inlineRangeProvider: InlineRangeProvider;
    get inlineRange$(): Signal<InlineRange | null>;
    setInlineRange: (inlineRange: InlineRange | null, leaveCaret?: boolean) => void;
    getInlineRange: () => InlineRange | null;
    readonly slots: {
        mounted: Subject<void>;
        unmounted: Subject<void>;
        renderComplete: Subject<void>;
        textChange: Subject<void>;
        inlineRangeSync: Subject<Range | null>;
        /**
         * Corresponding to the `compositionUpdate` and `beforeInput` events, and triggered only when the `inlineRange` is not null.
         * The parameter is the `event.data`.
         */
        inputting: Subject<string>;
        /**
         * Triggered only when the `inlineRange` is not null.
         */
        keydown: Subject<KeyboardEvent>;
    };
    readonly vLineRenderer: ((vLine: VLine) => TemplateResult) | null;
    readonly yText: Y.Text;
    get yTextDeltas(): any;
    get yTextLength(): number;
    get yTextString(): string;
    readonly isEmbed: (delta: DeltaInsert<TextAttributes>) => boolean;
    constructor(yText: InlineEditor['yText'], ops?: {
        isEmbed?: (delta: DeltaInsert<TextAttributes>) => boolean;
        hooks?: InlineHookService<TextAttributes>['hooks'];
        inlineRangeProvider?: InlineRangeProvider;
        vLineRenderer?: (vLine: VLine) => TemplateResult;
    });
    mount(rootElement: HTMLElement, eventSource?: HTMLElement, isReadonly?: boolean): void;
    unmount(): void;
    setReadonly(isReadonly: boolean): void;
    /**
     * @param withoutTransact Execute a transaction without capturing the history.
     */
    transact(fn: () => void, withoutTransact?: boolean): void;
}
