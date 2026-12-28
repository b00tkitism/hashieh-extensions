import { UIEventState } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/base";
type KeyboardEventStateOptions = {
    event: KeyboardEvent;
    composing: boolean;
};
export declare class KeyboardEventState extends UIEventState {
    composing: boolean;
    raw: KeyboardEvent;
    type: string;
    constructor({ event, composing }: KeyboardEventStateOptions);
}
declare global {
    interface BlockSuiteUIEventState {
        keyboardState: KeyboardEventState;
    }
}
export {};
