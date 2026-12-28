import { type ServiceIdentifier } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index";
import { Bound } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/gfx/index";
import type { PointerEventState } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/state/pointer";
import type { GfxBlockComponent } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/index";
import { GfxExtension } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/extension";
import { GfxBlockElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/gfx-block-model";
import type { GfxModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/model";
import { GfxPrimitiveElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/element-model";
import type { GfxElementModelView } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/view/view";
import { type SupportedEvents } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/event";
import { type OptionResize, type ResizeHandle, type RotateOption } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/resize/manager";
import type { RequestElementsCloneContext } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/types/clone";
import type { DragInitializationOption } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/types/drag";
import type { BoxSelectionContext, RotateConstraint } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/types/view";
type ExtensionPointerHandler = Exclude<SupportedEvents, 'pointerleave' | 'pointerenter'>;
export declare const InteractivityIdentifier: ServiceIdentifier<InteractivityManager>;
export declare class InteractivityManager extends GfxExtension {
    static key: string;
    private readonly _disposable;
    private canvasEventHandler;
    mounted(): void;
    activeInteraction$: import("@preact/signals-core").Signal<{
        type: 'move' | 'resize' | 'rotate';
        elements: GfxModel[];
    } | null>;
    unmounted(): void;
    get interactExtensions(): Map<string, import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").InteractivityExtension>;
    get keyboard(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/keyboard").KeyboardController;
    private _safeExecute;
    /**
     * Dispatch event to extensions and gfx view.
     * @param eventName
     * @param evt
     * @returns
     */
    dispatchEvent(eventName: ExtensionPointerHandler, evt: PointerEventState): {
        preventDefaultState: boolean;
        handledByView: boolean;
    } | undefined;
    private _getSelectionConfig;
    private _getSuggestedTarget;
    /**
     * Handle element selection.
     * @param evt The pointer event that triggered the selection.
     * @returns True if the element was selected, false otherwise.
     */
    handleElementSelection(evt: PointerEventState): boolean;
    handleBoxSelection(context: {
        box: BoxSelectionContext['box'];
    }): GfxModel[];
    /**
     * Initialize elements movements.
     * It will handle drag start, move and end events automatically.
     * Note: Call this when mouse is already down.
     */
    handleElementMove(options: DragInitializationOption): void;
    handleElementRotate(options: Omit<RotateOption, 'onRotateStart' | 'onRotateEnd' | 'onRotateUpdate'> & {
        onRotateUpdate?: (payload: {
            currentAngle: number;
            delta: number;
        }) => void;
        onRotateStart?: () => void;
        onRotateEnd?: () => void;
    }): void;
    private _getViewRotateConfig;
    private _getViewResizeConfig;
    getRotateConfig(options: {
        elements: GfxModel[];
    }): {
        initialRotate: number;
        rotatable: boolean;
        viewConfigMap: Map<string, {
            model: GfxModel;
            view: GfxElementModelView | GfxBlockComponent;
            handlers: Required<{
                beforeRotate?: (context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/types/view").BeforeRotateContext) => void;
                onRotateStart?(context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").RotateStartContext & {
                    default: (context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").RotateStartContext) => void;
                    model: GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps> | import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>;
                    view: GfxBlockComponent<GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps>, import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockService, string> | GfxElementModelView<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>, object>;
                }): void;
                onRotateMove?(context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").RotateStartContext & {
                    newBound: Bound;
                    originalBound: Bound;
                    newRotate: number;
                    originalRotate: number;
                    matrix: DOMMatrix;
                } & {
                    default: (context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").RotateMoveContext) => void;
                    model: GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps> | import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>;
                    view: GfxBlockComponent<GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps>, import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockService, string> | GfxElementModelView<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>, object>;
                }): void;
                onRotateEnd?(context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").RotateStartContext & {
                    default: (context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").RotateStartContext) => void;
                    model: GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps> | import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>;
                    view: GfxBlockComponent<GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps>, import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockService, string> | GfxElementModelView<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>, object>;
                }): void;
            }>;
            defaultHandlers: Required<{
                beforeRotate?: (context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/types/view").BeforeRotateContext) => void;
                onRotateStart?(context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").RotateStartContext & {
                    default: (context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").RotateStartContext) => void;
                    model: GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps> | import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>;
                    view: GfxBlockComponent<GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps>, import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockService, string> | GfxElementModelView<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>, object>;
                }): void;
                onRotateMove?(context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").RotateStartContext & {
                    newBound: Bound;
                    originalBound: Bound;
                    newRotate: number;
                    originalRotate: number;
                    matrix: DOMMatrix;
                } & {
                    default: (context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").RotateMoveContext) => void;
                    model: GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps> | import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>;
                    view: GfxBlockComponent<GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps>, import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockService, string> | GfxElementModelView<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>, object>;
                }): void;
                onRotateEnd?(context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").RotateStartContext & {
                    default: (context: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index").RotateStartContext) => void;
                    model: GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps> | import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>;
                    view: GfxBlockComponent<GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps>, import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockService, string> | GfxElementModelView<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>, object>;
                }): void;
            }>;
            constraint: Required<RotateConstraint>;
        }>;
    };
    getResizeHandlers(options: {
        elements: GfxModel[];
    }): ResizeHandle[];
    handleElementResize(options: Omit<OptionResize, 'lockRatio' | 'onResizeStart' | 'onResizeEnd' | 'onResizeUpdate' | 'onResizeMove'> & {
        onResizeStart?: () => void;
        onResizeEnd?: () => void;
        onResizeUpdate?: (payload: {
            lockRatio: boolean;
            scaleX: number;
            scaleY: number;
            exceed: {
                w: boolean;
                h: boolean;
            };
        }) => void;
    }): void;
    requestElementClone(options: RequestElementsCloneContext): Promise<{
        elements: GfxModel[];
    } | undefined>;
}
export {};
