import type { BlockSchemaType } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/model/block/zod";
import type { ExtensionType } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/extension/extension";
export declare const BlockSchemaIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<{
    version: number;
    model: {
        role: string;
        flavour: string;
        parent?: string[] | undefined;
        children?: string[] | undefined;
        isFlatData?: boolean | undefined;
        lazyDefaults?: boolean | undefined;
        mirror?: string | undefined;
        frames?: ("children" | "text")[] | undefined;
        props?: ((args_0: import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").InternalPrimitives, ...args: unknown[]) => Record<string, any>) | undefined;
        toModel?: ((...args: unknown[]) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").BlockModel<object>) | undefined;
    };
    transformer?: ((args_0: Map<string, unknown>, ...args: unknown[]) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").BaseBlockTransformer<object>) | undefined;
}> & (<U extends {
    version: number;
    model: {
        role: string;
        flavour: string;
        parent?: string[] | undefined;
        children?: string[] | undefined;
        isFlatData?: boolean | undefined;
        lazyDefaults?: boolean | undefined;
        mirror?: string | undefined;
        frames?: ("children" | "text")[] | undefined;
        props?: ((args_0: import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").InternalPrimitives, ...args: unknown[]) => Record<string, any>) | undefined;
        toModel?: ((...args: unknown[]) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").BlockModel<object>) | undefined;
    };
    transformer?: ((args_0: Map<string, unknown>, ...args: unknown[]) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").BaseBlockTransformer<object>) | undefined;
} = {
    version: number;
    model: {
        role: string;
        flavour: string;
        parent?: string[] | undefined;
        children?: string[] | undefined;
        isFlatData?: boolean | undefined;
        lazyDefaults?: boolean | undefined;
        mirror?: string | undefined;
        frames?: ("children" | "text")[] | undefined;
        props?: ((args_0: import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").InternalPrimitives, ...args: unknown[]) => Record<string, any>) | undefined;
        toModel?: ((...args: unknown[]) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").BlockModel<object>) | undefined;
    };
    transformer?: ((args_0: Map<string, unknown>, ...args: unknown[]) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").BaseBlockTransformer<object>) | undefined;
}>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare function BlockSchemaExtension(blockSchema: BlockSchemaType): ExtensionType;
