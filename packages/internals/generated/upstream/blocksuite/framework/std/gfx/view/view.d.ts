import { type Container } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index";
import { DisposableGroup } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/disposable/index";
import { type Bound, type IVec } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/gfx/index";
import type { Extension } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { PointerEventState } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/index";
import type { EditorHost } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/index";
import type { GfxController } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index";
import type { BoxSelectionContext, DragEndContext, DragMoveContext, DragStartContext, GfxViewTransformInterface } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index";
import type { GfxElementGeometry, PointTestOptions } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/base";
import { GfxPrimitiveElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/element-model";
import type { GfxLocalElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/local-element-model";
export type EventsHandlerMap = {
    click: PointerEventState;
    dblclick: PointerEventState;
    pointerdown: PointerEventState;
    pointerenter: PointerEventState;
    pointerleave: PointerEventState;
    pointermove: PointerEventState;
    pointerup: PointerEventState;
    dragstart: PointerEventState;
    dragmove: PointerEventState;
    dragend: PointerEventState;
};
export type SupportedEvent = keyof EventsHandlerMap;
export declare const GfxElementModelViewExtIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<typeof GfxElementModelView> & (<U extends typeof GfxElementModelView = typeof GfxElementModelView>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare class GfxElementModelView<T extends GfxLocalElementModel | GfxPrimitiveElementModel = GfxPrimitiveElementModel | GfxLocalElementModel, RendererContext = object> implements GfxElementGeometry, Extension, GfxViewTransformInterface {
    readonly gfx: GfxController;
    static type: string;
    private readonly _handlers;
    private _isConnected;
    protected disposable: DisposableGroup;
    readonly model: T;
    get isConnected(): boolean;
    get rotate(): number;
    get surface(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").SurfaceBlockModel;
    get type(): string;
    get std(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockStdScope;
    constructor(model: T, gfx: GfxController);
    static setup(di: Container): void;
    containsBound(bounds: Bound): boolean;
    /**
     * Dispatches an event to the view.
     * @param event
     * @param evt
     * @returns Whether the event view has any handlers for the event.
     */
    dispatch<K extends keyof EventsHandlerMap>(event: K, evt: EventsHandlerMap[K]): boolean;
    getLineIntersections(start: IVec, end: IVec): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/gfx/index").PointLocation[] | null;
    getNearestPoint(point: IVec): IVec;
    getRelativePointLocation(relativePoint: IVec): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/gfx/index").PointLocation;
    includesPoint(x: number, y: number, _: PointTestOptions, __: EditorHost): boolean;
    intersectsBound(bound: Bound): boolean;
    off<K extends keyof EventsHandlerMap>(event: K, callback: (evt: EventsHandlerMap[K]) => void): void;
    on<K extends keyof EventsHandlerMap>(event: K, callback: (evt: EventsHandlerMap[K]) => void): () => void;
    once<K extends keyof EventsHandlerMap>(event: K, callback: (evt: EventsHandlerMap[K]) => void): () => void;
    onCreated(): void;
    onDragStart(_: DragStartContext): void;
    onDragEnd(_: DragEndContext): void;
    onDragMove({ dx, dy, currentBound }: DragMoveContext): void;
    onBoxSelected(_: BoxSelectionContext): boolean | void;
    /**
     * Called when the view is destroyed.
     * Override this method requires calling `super.onDestroyed()`.
     */
    onDestroyed(): void;
    render(_: RendererContext): void;
}
