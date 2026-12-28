import type { BlockModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { StaticValue } from 'lit/static-html.js';
export type BlockViewType = StaticValue | ((model: BlockModel) => StaticValue);
export type WidgetViewType = StaticValue;
