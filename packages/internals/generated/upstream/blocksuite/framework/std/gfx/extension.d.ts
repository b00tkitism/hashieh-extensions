import { type Container } from "@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index";
import { Extension } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { GfxController } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/controller";
export declare const GfxExtensionIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<GfxExtension> & (<U extends GfxExtension = GfxExtension>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const GfxClassExtenderIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<{
    extendFn: (gfx: GfxController) => void;
}> & (<U extends {
    extendFn: (gfx: GfxController) => void;
} = {
    extendFn: (gfx: GfxController) => void;
}>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare abstract class GfxExtension extends Extension {
    protected readonly gfx: GfxController;
    static key: string;
    get std(): import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockStdScope;
    constructor(gfx: GfxController);
    static extendGfx(_: GfxController): void;
    static setup(di: Container): void;
    mounted(): void;
    unmounted(): void;
}
