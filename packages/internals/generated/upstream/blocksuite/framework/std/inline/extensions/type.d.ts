import type { AttributeRenderer, InlineEditor, InlineRange } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/index";
import type { BaseTextAttributes, DeltaInsert } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type * as Y from 'yjs';
import type { AnyZodObject, KeySchema, ZodEffects, ZodRecord } from 'zod';
export type InlineSpecs<TextAttributes extends BaseTextAttributes = BaseTextAttributes> = {
    name: keyof TextAttributes | string;
    schema: AnyZodObject | ZodEffects<ZodRecord<KeySchema>, Partial<Record<string, unknown>>, unknown>;
    match: (delta: DeltaInsert<TextAttributes>) => boolean;
    renderer: AttributeRenderer<TextAttributes>;
    embed?: boolean;
    wrapper?: boolean;
};
export type InlineMarkdownMatchAction<   AffineTextAttributes extends BaseTextAttributes = BaseTextAttributes> = (props: {
    inlineEditor: InlineEditor<AffineTextAttributes>;
    prefixText: string;
    inlineRange: InlineRange;
    pattern: RegExp;
    undoManager: Y.UndoManager;
}) => void;
export type InlineMarkdownMatch<AffineTextAttributes extends BaseTextAttributes = BaseTextAttributes> = {
    name: string;
    pattern: RegExp;
    action: InlineMarkdownMatchAction<AffineTextAttributes>;
};
