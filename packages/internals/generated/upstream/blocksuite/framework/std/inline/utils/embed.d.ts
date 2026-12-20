import type { BaseTextAttributes, DeltaInsert } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { InlineEditor } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/inline-editor";
export declare function isInEmbedElement(node: Node): boolean;
export declare function isInEmbedGap(node: Node): boolean;
export declare function transformDeltasToEmbedDeltas<TextAttributes extends BaseTextAttributes = BaseTextAttributes>(editor: InlineEditor<TextAttributes>, deltas: DeltaInsert<TextAttributes>[]): DeltaInsert<TextAttributes>[];
