import { UIEventState } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/base";
export declare enum EventScopeSourceType {
    Selection = "selection",
    Target = "target"
}
export type EventSourceStateOptions = {
    event: Event;
    sourceType: EventScopeSourceType;
};
export declare class EventSourceState extends UIEventState {
    readonly sourceType: EventScopeSourceType;
    type: string;
    constructor({ event, sourceType }: EventSourceStateOptions);
}
declare global {
    interface BlockSuiteUIEventState {
        sourceState: EventSourceState;
    }
}
