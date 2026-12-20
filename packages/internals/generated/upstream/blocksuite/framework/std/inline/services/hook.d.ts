import type { BaseTextAttributes } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { InlineEditor } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/inline-editor";
import type { InlineRange } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/types";
export interface BeforeinputHookCtx<TextAttributes extends BaseTextAttributes> {
    inlineEditor: InlineEditor<TextAttributes>;
    raw: InputEvent;
    inlineRange: InlineRange;
    data: string | null;
    attributes: TextAttributes;
}
export interface CompositionEndHookCtx<TextAttributes extends BaseTextAttributes> {
    inlineEditor: InlineEditor<TextAttributes>;
    raw: CompositionEvent;
    inlineRange: InlineRange;
    data: string | null;
    attributes: TextAttributes;
}
export type HookContext<TextAttributes extends BaseTextAttributes> = BeforeinputHookCtx<TextAttributes> | CompositionEndHookCtx<TextAttributes>;
export declare class InlineHookService<TextAttributes extends BaseTextAttributes> {
    readonly editor: InlineEditor<TextAttributes>;
    readonly hooks: {
        beforeinput?: (props: BeforeinputHookCtx<TextAttributes>) => void;
        compositionEnd?: (props: CompositionEndHookCtx<TextAttributes>) => void;
    };
    constructor(editor: InlineEditor<TextAttributes>, hooks?: {
        beforeinput?: (props: BeforeinputHookCtx<TextAttributes>) => void;
        compositionEnd?: (props: CompositionEndHookCtx<TextAttributes>) => void;
    });
}
