import { UIEventState } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/base";
type DndEventStateOptions = {
    event: DragEvent;
};
export declare class DndEventState extends UIEventState {
    raw: DragEvent;
    type: string;
    constructor({ event }: DndEventStateOptions);
}
declare global {
    interface BlockSuiteUIEventState {
        dndState: DndEventState;
    }
}
export {};
