import { type Container } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index";
import { Extension } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { LifeCycleWatcher } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/extension/lifecycle-watcher";
import type { BlockStdScope } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/scope/std-scope";
import type { SurfaceMiddleware } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/surface-model";
export declare abstract class SurfaceMiddlewareBuilder extends Extension {
    protected std: BlockStdScope;
    static key: string;
    abstract middleware: SurfaceMiddleware;
    get gfx(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/controller").GfxController;
    constructor(std: BlockStdScope);
    static setup(di: Container): void;
    mounted(): void;
    unmounted(): void;
}
export declare const SurfaceMiddlewareBuilderIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<SurfaceMiddlewareBuilder> & (<U extends SurfaceMiddlewareBuilder = SurfaceMiddlewareBuilder>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare class SurfaceMiddlewareExtension extends LifeCycleWatcher {
    static key: string;
    mounted(): void;
}
