import type { PointerEventState } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/event/index";
import type { GfxController } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/controller";
import type { SupportedEvent } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/view/view";
export declare class GfxViewEventManager {
    private readonly gfx;
    private _hoveredElementsStack;
    private _draggingElement;
    private _callInReverseOrder;
    constructor(gfx: GfxController);
    dispatch(eventName: SupportedEvent, evt: PointerEventState): boolean | undefined;
    private _handleDrag;
    private _handlePointerMove;
}
