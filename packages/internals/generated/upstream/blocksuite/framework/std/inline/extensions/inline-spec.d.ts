import { type ServiceIdentifier, type ServiceProvider } from "@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index";
import type { BaseTextAttributes, ExtensionType } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { InlineSpecs } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/extensions/type";
export declare const InlineSpecIdentifier: ServiceIdentifier<unknown> & (<U extends unknown = unknown>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => ServiceIdentifier<U>);
export declare function InlineSpecExtension<TextAttributes extends BaseTextAttributes>(name: string, getSpec: (provider: ServiceProvider) => InlineSpecs<TextAttributes>): ExtensionType & {
    identifier: ServiceIdentifier<InlineSpecs<TextAttributes>>;
};
export declare function InlineSpecExtension<TextAttributes extends BaseTextAttributes>(spec: InlineSpecs<TextAttributes>): ExtensionType & {
    identifier: ServiceIdentifier<InlineSpecs<TextAttributes>>;
};
