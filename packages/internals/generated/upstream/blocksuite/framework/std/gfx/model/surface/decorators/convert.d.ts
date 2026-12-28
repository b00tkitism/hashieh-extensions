import type { GfxPrimitiveElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/element-model";
/**
 * The convert decorator is used to convert the property value before it's
 * set to the Y map.
 *
 * Note:
 * 1. This decorator function will not execute in model initialization.
 * @param fn
 * @returns
 */
export declare function convert<V, T extends GfxPrimitiveElementModel>(fn: (propValue: V, instance: T) => unknown): (_: unknown, context: ClassAccessorDecoratorContext) => ClassAccessorDecoratorResult<T, V>;
export declare function convertProps(propName: string | symbol, propValue: unknown, receiver: unknown): unknown;
