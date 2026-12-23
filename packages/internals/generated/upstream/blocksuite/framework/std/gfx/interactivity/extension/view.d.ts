import type { ExtensionType } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { BlockStdScope } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/scope/index";
import type { GfxBlockComponent } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/view/index";
import type { GfxController, GfxModel } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index";
import type { GfxElementModelView } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/view/view";
import type { BeforeResizeContext, BeforeRotateContext, ResizeConstraint, ResizeEndContext, ResizeMoveContext, ResizeStartContext, RotateEndContext, RotateMoveContext, RotateStartContext, SelectableContext, SelectContext } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/types/view";
type ExtendedViewContext<T extends GfxBlockComponent | GfxElementModelView, Context, DefaultReturnType = void> = {
    /**
     * The default function of the interaction.
     * If the interaction is handled by the extension, the default function will not be executed.
     * But extension can choose to call the default function by `context.default(context)` if needed.
     */
    default: (context: Context) => DefaultReturnType;
    model: T['model'];
    view: T;
};
type ViewInteractionHandleContext<T extends GfxBlockComponent | GfxElementModelView> = {
    std: BlockStdScope;
    gfx: GfxController;
    view: T;
    model: T['model'];
    /**
     * Used to add an element to resize list.
     * @param model
     */
    add(element: GfxModel): void;
    /**
     * Used to remove an element from resize list.
     * @param element
     */
    delete(element: GfxModel): void;
};
export type GfxViewInteractionConfig<T extends GfxBlockComponent | GfxElementModelView = GfxBlockComponent | GfxElementModelView> = {
    readonly resizeConstraint?: ResizeConstraint;
    /**
     * Whether commands that give several elements the same size leave this one,
     * and what contains it, at its own size. Its handles are not affected.
     */
    readonly keepsSize?: (model: T['model']) => boolean;
    /**
     * The function that will be called when the view is resized.
     * You can add or delete the resize element before resize starts in this function.,
     * And return handlers to customize the resize behavior.
     * @param context
     * @returns
     */
    handleResize?: (context: ViewInteractionHandleContext<T>) => {
        /**
         * Called before resize starts. When this method is called, the resize elements are confirmed and will not be changed.
         * You can set the resize constraint in this method.
         * @param context
         * @returns
         */
        beforeResize?: (context: BeforeResizeContext) => void;
        onResizeStart?(context: ResizeStartContext & ExtendedViewContext<T, ResizeStartContext>): void;
        onResizeMove?(context: ResizeMoveContext & ExtendedViewContext<T, ResizeMoveContext>): void;
        onResizeEnd?(context: ResizeEndContext & ExtendedViewContext<T, ResizeEndContext>): void;
    };
    handleRotate?: (context: ViewInteractionHandleContext<T>) => {
        beforeRotate?: (context: BeforeRotateContext) => void;
        onRotateStart?(context: RotateStartContext & ExtendedViewContext<T, RotateStartContext>): void;
        onRotateMove?(context: RotateMoveContext & ExtendedViewContext<T, RotateMoveContext>): void;
        onRotateEnd?(context: RotateEndContext & ExtendedViewContext<T, RotateEndContext>): void;
    };
    handleSelection?: (context: Omit<ViewInteractionHandleContext<T>, 'add' | 'delete'>) => {
        selectable?: (context: SelectableContext & ExtendedViewContext<T, SelectableContext, boolean>) => boolean;
        onSelect?: (context: SelectContext & ExtendedViewContext<T, SelectContext, boolean | void>) => boolean | void;
    };
};
export declare const GfxViewInteractionIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<GfxViewInteractionConfig<GfxBlockComponent<import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxBlockElementModel<import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps>, import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockService, string> | GfxElementModelView<import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxPrimitiveElementModel<import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>, object>>> & (<U extends GfxViewInteractionConfig<GfxBlockComponent<import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxBlockElementModel<import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps>, import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockService, string> | GfxElementModelView<import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxPrimitiveElementModel<import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>, object>> = GfxViewInteractionConfig<GfxBlockComponent<import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxBlockElementModel<import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps>, import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockService, string> | GfxElementModelView<import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxLocalElementModel | import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxPrimitiveElementModel<import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>, object>>>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare function GfxViewInteractionExtension<T extends GfxBlockComponent | GfxElementModelView>(viewType: string, config: GfxViewInteractionConfig<T>): ExtensionType;
export {};
