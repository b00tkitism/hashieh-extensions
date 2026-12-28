import type { BaseTextAttributes, DeltaInsert } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
export declare function transformDelta<TextAttributes extends BaseTextAttributes>(delta: DeltaInsert<TextAttributes>): (DeltaInsert<TextAttributes> | '\n')[];
/**
 * convert a delta insert array to chunks, each chunk is a line
 */
export declare function deltaInsertsToChunks<TextAttributes extends BaseTextAttributes>(delta: DeltaInsert<TextAttributes>[]): DeltaInsert<TextAttributes>[][];
