import type { GfxPrimitiveElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/element-model";
export declare function getFieldPropsSet(target: unknown): Set<string | symbol>;
export declare function field<V, T extends GfxPrimitiveElementModel>(fallback?: V): (_: ClassAccessorDecoratorTarget<T, V>, context: ClassAccessorDecoratorContext) => ClassAccessorDecoratorResult<T, V>;
