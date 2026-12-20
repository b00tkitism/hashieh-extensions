import { type GfxBlockComponent } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/view/index";
import type { GfxController } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/controller";
import { GfxExtension } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/extension";
import type { GfxModel } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/model";
import type { GfxLocalElementModel } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/local-element-model";
import { GfxElementModelView } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/view/view";
export declare class ViewManager extends GfxExtension {
    static key: string;
    private readonly _disposable;
    private readonly _viewCtorMap;
    private readonly _viewMap;
    constructor(gfx: GfxController);
    static extendGfx(gfx: GfxController): void;
    get(model: GfxModel | GfxLocalElementModel | string): GfxElementModelView | GfxBlockComponent | null;
    mounted(): void;
    unmounted(): void;
}
declare module '../controller.js' {
    interface GfxController {
        readonly view: ViewManager;
    }
}
