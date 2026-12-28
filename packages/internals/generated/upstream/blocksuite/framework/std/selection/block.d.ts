import { BaseSelection } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
export declare class BlockSelection extends BaseSelection {
    static group: string;
    static type: string;
    static fromJSON(json: Record<string, unknown>): BlockSelection;
    equals(other: BaseSelection): boolean;
    toJSON(): Record<string, unknown>;
}
export declare const BlockSelectionExtension: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").ExtensionType;
