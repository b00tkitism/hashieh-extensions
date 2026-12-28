import type { Awareness } from 'y-protocols/awareness';
import type { AwarenessSource } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/sync/awareness/source";
export declare class AwarenessEngine {
    readonly awareness: Awareness;
    readonly sources: AwarenessSource[];
    constructor(awareness: Awareness, sources: AwarenessSource[]);
    connect(): void;
    disconnect(): void;
}
