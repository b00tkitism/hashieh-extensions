import { type ServiceIdentifier } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index";
import { type BaseTextAttributes, type DeltaInsert, type ExtensionType } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { z } from 'zod';
import type { BlockStdScope } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/scope/index";
import type { AttributeRenderer } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/types";
import type { InlineMarkdownMatch, InlineSpecs } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/extensions/type";
export declare class InlineManager<TextAttributes extends BaseTextAttributes> {
    readonly std: BlockStdScope;
    readonly enableMarkdown: boolean;
    embedChecker: (delta: DeltaInsert<TextAttributes>) => boolean;
    getRenderer: () => AttributeRenderer<TextAttributes>;
    getSchema: () => z.ZodSchema;
    get markdownMatches(): InlineMarkdownMatch<TextAttributes>[];
    readonly specs: Array<InlineSpecs<TextAttributes>>;
    constructor(std: BlockStdScope, enableMarkdown: boolean, ...specs: Array<InlineSpecs<TextAttributes>>);
}
export type InlineManagerExtensionConfig<TextAttributes extends BaseTextAttributes> = {
    id: string;
    enableMarkdown?: boolean;
    specs: ServiceIdentifier<InlineSpecs<TextAttributes>>[];
};
export declare function InlineManagerExtension<TextAttributes extends BaseTextAttributes>({ id, enableMarkdown, specs, }: InlineManagerExtensionConfig<TextAttributes>): ExtensionType & {
    identifier: ServiceIdentifier<InlineManager<TextAttributes>>;
};
