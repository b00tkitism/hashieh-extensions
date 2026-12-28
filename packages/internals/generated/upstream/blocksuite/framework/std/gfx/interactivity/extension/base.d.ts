import { type Container } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index";
import { Extension } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { GfxController } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/controller";
import type { GfxModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/model";
import type { GfxInteractivityContext, SupportedEvents } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/event";
import type { ExtensionElementsCloneContext } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/types/clone";
import type { DragExtensionInitializeContext, ExtensionDragEndContext, ExtensionDragMoveContext, ExtensionDragStartContext } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/types/drag";
import type { ExtensionElementResizeContext, ExtensionElementResizeEndContext, ExtensionElementResizeMoveContext, ExtensionElementResizeStartContext } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/types/resize";
import type { ExtensionElementSelectContext } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/types/select";
export declare const InteractivityExtensionIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<InteractivityExtension> & (<U extends InteractivityExtension = InteractivityExtension>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare class InteractivityExtension extends Extension {
    protected readonly gfx: GfxController;
    static key: string;
    get std(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockStdScope;
    event: Omit<InteractivityEventAPI, 'emit'>;
    action: Omit<InteractivityActionAPI, 'emit'>;
    constructor(gfx: GfxController);
    mounted(): void;
    /**
     * Override this method should call `super.unmounted()`
     */
    unmounted(): void;
    static setup(di: Container): void;
}
export declare class InteractivityEventAPI {
    private readonly _handlersMap;
    on(eventName: SupportedEvents, handler: (evt: GfxInteractivityContext) => void): () => void;
    emit(eventName: SupportedEvents, evt: GfxInteractivityContext): void;
    destroy(): void;
}
export type ActionContextMap = {
    dragInitialize: {
        context: DragExtensionInitializeContext;
        returnType: {
            onDragStart?: (context: ExtensionDragStartContext) => void;
            onDragMove?: (context: ExtensionDragMoveContext) => void;
            onDragEnd?: (context: ExtensionDragEndContext) => void;
            clear?: () => void;
        };
    };
    elementsClone: {
        context: ExtensionElementsCloneContext;
        returnType: Promise<{
            elements: GfxModel[];
        } | undefined>;
    };
    elementResize: {
        context: ExtensionElementResizeContext;
        returnType: {
            onResizeStart?: (context: ExtensionElementResizeStartContext) => void;
            onResizeMove?: (context: ExtensionElementResizeMoveContext) => void;
            onResizeEnd?: (context: ExtensionElementResizeEndContext) => void;
        };
    };
    elementSelect: {
        context: ExtensionElementSelectContext;
        returnType: void;
    };
};
export declare class InteractivityActionAPI {
    private readonly _handlers;
    onDragInitialize(handler: (ctx: ActionContextMap['dragInitialize']['context']) => ActionContextMap['dragInitialize']['returnType']): () => void;
    onElementResize(handler: (ctx: ActionContextMap['elementResize']['context']) => ActionContextMap['elementResize']['returnType']): () => boolean;
    onRequestElementsClone(handler: (ctx: ActionContextMap['elementsClone']['context']) => ActionContextMap['elementsClone']['returnType']): () => boolean;
    onElementSelect(handler: (ctx: ActionContextMap['elementSelect']['context']) => ActionContextMap['elementSelect']['returnType']): () => boolean;
    emit<K extends keyof ActionContextMap>(event: K, context: ActionContextMap[K]['context']): ActionContextMap[K]['returnType'] | undefined;
    destroy(): void;
}
