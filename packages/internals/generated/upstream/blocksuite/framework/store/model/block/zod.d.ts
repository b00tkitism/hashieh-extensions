import type * as Y from 'yjs';
import { z } from 'zod';
import { Boxed, Text } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/reactive/index";
import type { BaseBlockTransformer } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/transformer/base";
import type { BlockModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/model/block/block-model";
export type RoleType = 'root' | 'content' | string;
export interface InternalPrimitives {
    Text: (input?: Y.Text | string) => Text;
    Boxed: <T>(input: T) => Boxed<T>;
}
export declare const internalPrimitives: InternalPrimitives;
export declare const BlockSchema: z.ZodObject<{
    version: z.ZodNumber;
    model: z.ZodObject<{
        role: z.ZodString;
        flavour: z.ZodString;
        parent: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        children: z.ZodOptional<z.ZodArray<z.ZodString, "many">>;
        isFlatData: z.ZodOptional<z.ZodBoolean>;
        lazyDefaults: z.ZodOptional<z.ZodBoolean>;
        mirror: z.ZodOptional<z.ZodString>;
        frames: z.ZodOptional<z.ZodArray<z.ZodEnum<["text", "children"]>, "many">>;
        props: z.ZodOptional<z.ZodFunction<z.ZodTuple<[z.ZodType<InternalPrimitives, z.ZodTypeDef, InternalPrimitives>], z.ZodUnknown>, z.ZodRecord<z.ZodString, z.ZodAny>>>;
        toModel: z.ZodOptional<z.ZodFunction<z.ZodTuple<[], z.ZodUnknown>, z.ZodType<BlockModel<object>, z.ZodTypeDef, BlockModel<object>>>>;
    }, "strip", z.ZodTypeAny, {
        role: string;
        flavour: string;
        parent?: string[] | undefined;
        children?: string[] | undefined;
        isFlatData?: boolean | undefined;
        lazyDefaults?: boolean | undefined;
        mirror?: string | undefined;
        frames?: ("children" | "text")[] | undefined;
        props?: ((args_0: InternalPrimitives, ...args: unknown[]) => Record<string, any>) | undefined;
        toModel?: ((...args: unknown[]) => BlockModel<object>) | undefined;
    }, {
        role: string;
        flavour: string;
        parent?: string[] | undefined;
        children?: string[] | undefined;
        isFlatData?: boolean | undefined;
        lazyDefaults?: boolean | undefined;
        mirror?: string | undefined;
        frames?: ("children" | "text")[] | undefined;
        props?: ((args_0: InternalPrimitives, ...args: unknown[]) => Record<string, any>) | undefined;
        toModel?: ((...args: unknown[]) => BlockModel<object>) | undefined;
    }>;
    transformer: z.ZodOptional<z.ZodFunction<z.ZodTuple<[z.ZodType<Map<string, unknown>, z.ZodTypeDef, Map<string, unknown>>], z.ZodUnknown>, z.ZodType<BaseBlockTransformer<object>, z.ZodTypeDef, BaseBlockTransformer<object>>>>;
}, "strip", z.ZodTypeAny, {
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
        props?: ((args_0: InternalPrimitives, ...args: unknown[]) => Record<string, any>) | undefined;
        toModel?: ((...args: unknown[]) => BlockModel<object>) | undefined;
    };
    transformer?: ((args_0: Map<string, unknown>, ...args: unknown[]) => BaseBlockTransformer<object>) | undefined;
}, {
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
        props?: ((args_0: InternalPrimitives, ...args: unknown[]) => Record<string, any>) | undefined;
        toModel?: ((...args: unknown[]) => BlockModel<object>) | undefined;
    };
    transformer?: ((args_0: Map<string, unknown>, ...args: unknown[]) => BaseBlockTransformer<object>) | undefined;
}>;
export type BlockSchemaType = z.infer<typeof BlockSchema>;
export type PropsGetter<Props> = (internalPrimitives: InternalPrimitives) => Props;
export declare function defineBlockSchema<Flavour extends string, Role extends RoleType, Props extends object, Metadata extends Readonly<{
    version: number;
    role: Role;
    parent?: string[];
    children?: string[];
    isFlatData?: boolean;
    /**
     * Supply missing props from the defaults on read, and never write them to
     * the document. Without this, opening a block that predates a prop writes
     * its default, which can replace the value another client has set.
     */
    lazyDefaults?: boolean;
    /**
     * The flavour of a parent that can hold a copy of this block's text, for
     * clients that do not know this block. While it does, the two are one block
     * for the user. See `Store.getMirror`.
     */
    mirror?: string;
    /**
     * What this block shows of its mirror, so that it belongs to this block.
     * - `text`: the user edits it there, and it need not be a copy.
     * - `children`: the other children. They move and go with this block.
     */
    frames?: ('text' | 'children')[];
}>, Model extends BlockModel<Props>, Transformer extends BaseBlockTransformer<Props>>(options: {
    flavour: Flavour;
    metadata: Metadata;
    props?: (internalPrimitives: InternalPrimitives) => Props;
    toModel?: () => Model;
    transformer?: (transformerConfig: Map<string, unknown>) => Transformer;
}): {
    version: number;
    model: {
        props: PropsGetter<Props>;
        flavour: Flavour;
    } & Metadata;
    transformer?: (transformerConfig: Map<string, unknown>) => Transformer;
};
