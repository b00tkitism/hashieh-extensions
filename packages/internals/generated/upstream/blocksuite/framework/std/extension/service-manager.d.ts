import { LifeCycleWatcher } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/extension/lifecycle-watcher";
export declare class ServiceManager extends LifeCycleWatcher {
    static readonly key = "serviceManager";
    mounted(): void;
    unmounted(): void;
}
