import type { Native2Y, TransformOptions } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/reactive/types";
export declare function native2Y<T>(value: T, { deep, transform }?: TransformOptions): Native2Y<T>;
export declare function y2Native(yAbstract: unknown, { deep, transform }?: TransformOptions): unknown;
