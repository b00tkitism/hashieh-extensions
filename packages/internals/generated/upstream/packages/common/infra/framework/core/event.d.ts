import type { FrameworkProvider } from "@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/index";
import type { Service } from "@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/components/service";
export interface FrameworkEvent<T> {
    id: string;
    _type: T;
}
export declare function createEvent<T>(id: string): FrameworkEvent<T>;
export type FrameworkEventType<T> = T extends FrameworkEvent<infer E> ? E : never;
export declare class EventBus {
    private readonly parent?;
    private listeners;
    constructor(provider: FrameworkProvider, parent?: EventBus | undefined);
    get root(): EventBus;
    on<T>(event: FrameworkEvent<T>, listener: (event: T) => void): () => void;
    private off;
    emit<T>(event: FrameworkEvent<T>, payload: T): void;
    dispose(): void;
}
interface EventHandler {
    event: FrameworkEvent<any>;
    handler: (payload: any) => void;
}
export declare const EventHandler: import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/types").Identifier<EventHandler> & ((variant: import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/types").ComponentVariant) => import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/types").Identifier<EventHandler>);
export declare const OnEvent: <E extends FrameworkEvent<any>, C extends abstract new (...args: any) => any, I = InstanceType<C>>(e: E, pick: I extends Service ? (i: I) => (e: FrameworkEventType<E>) => void : never) => (target: C) => C;
export {};
