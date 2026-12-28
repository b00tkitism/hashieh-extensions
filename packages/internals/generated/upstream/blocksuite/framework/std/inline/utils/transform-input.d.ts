import type { BaseTextAttributes } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { InlineEditor } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/inline-editor";
import type { InlineRange } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/types";
export declare function transformInput<TextAttributes extends BaseTextAttributes>(inputType: string, data: string | null, attributes: TextAttributes, inlineRange: InlineRange, editor: InlineEditor): void;
