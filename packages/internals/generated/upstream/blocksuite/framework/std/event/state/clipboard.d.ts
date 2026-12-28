import { UIEventState } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/base";
type ClipboardEventStateOptions = {
    event: ClipboardEvent;
};
export declare class ClipboardEventState extends UIEventState {
    raw: ClipboardEvent;
    type: string;
    constructor({ event }: ClipboardEventStateOptions);
}
declare global {
    interface BlockSuiteUIEventState {
        clipboardState: ClipboardEventState;
    }
}
export {};
