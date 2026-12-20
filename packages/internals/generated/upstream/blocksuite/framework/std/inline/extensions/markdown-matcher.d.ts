import { type ServiceIdentifier } from "@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index";
import type { BaseTextAttributes, ExtensionType } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { InlineMarkdownMatch } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/extensions/type";
export declare const MarkdownMatcherIdentifier: ServiceIdentifier<unknown> & (<U extends unknown = unknown>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => ServiceIdentifier<U>);
export declare function InlineMarkdownExtension<TextAttributes extends BaseTextAttributes>(matcher: InlineMarkdownMatch<TextAttributes>): ExtensionType & {
    identifier: ServiceIdentifier<InlineMarkdownMatch<TextAttributes>>;
};
