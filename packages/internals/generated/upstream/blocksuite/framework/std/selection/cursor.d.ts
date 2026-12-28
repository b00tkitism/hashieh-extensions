import { BaseSelection } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
export declare class CursorSelection extends BaseSelection {
    static group: string;
    static type: string;
    readonly x: number;
    readonly y: number;
    constructor(x: number, y: number);
    static fromJSON(json: Record<string, unknown>): CursorSelection;
    equals(other: BaseSelection): boolean;
    toJSON(): Record<string, unknown>;
}
export declare const CursorSelectionExtension: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").ExtensionType;
