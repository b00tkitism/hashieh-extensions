import type { IBound, IPoint, IVec } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/gfx/index";
import type { GfxModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/model";
import type { ResizeHandle } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/resize/manager";
export type ExtensionElementResizeContext = {
    elements: GfxModel[];
};
export type ExtensionElementResizeStartContext = {
    elements: GfxModel[];
    /**
     * The position of the handle in the browser coordinate space.
     */
    handlePos: IVec;
    /**
     * The sign (or normal vector) of the handle.
     */
    handleSign: IPoint;
    handle: ResizeHandle;
};
export type ExtensionElementResizeEndContext = ExtensionElementResizeStartContext;
export type ExtensionElementResizeMoveContext = ExtensionElementResizeStartContext & {
    scaleX: number;
    scaleY: number;
    originalBound: IBound;
    currentHandlePos: IVec;
    lockRatio: boolean;
    suggest: (distance: {
        scaleX: number;
        scaleY: number;
    }) => void;
};
