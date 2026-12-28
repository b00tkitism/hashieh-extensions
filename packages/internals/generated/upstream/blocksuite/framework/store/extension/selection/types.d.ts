import type { BaseSelection } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/extension/selection/base";
export interface SelectionConstructor<T extends BaseSelection = BaseSelection> {
    type: string;
    group: string;
    new (...args: any[]): T;
    fromJSON(json: Record<string, unknown>): T;
}
