import type { DocSource } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/sync/doc/source";
export declare class NoopDocSource implements DocSource {
    name: string;
    pull(_docId: string, _data: Uint8Array): null;
    push(_docId: string, _data: Uint8Array): void;
    subscribe(_cb: (docId: string, data: Uint8Array) => void, _disconnect: (reason: string) => void): () => void;
}
