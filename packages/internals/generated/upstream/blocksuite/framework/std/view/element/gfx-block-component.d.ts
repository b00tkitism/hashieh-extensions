import type { BlockService } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/extension/index";
import type { BoxSelectionContext, DragMoveContext, GfxViewTransformInterface } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/interactivity/index";
import type { GfxBlockElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/gfx-block-model";
import { BlockComponent } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/element/block-component";
export declare function isGfxBlockComponent(element: unknown): element is GfxBlockComponent;
export declare const GfxElementSymbol: unique symbol;
export declare abstract class GfxBlockComponent<Model extends GfxBlockElementModel = GfxBlockElementModel, Service extends BlockService = BlockService, WidgetName extends string = string> extends BlockComponent<Model, Service, WidgetName> implements GfxViewTransformInterface {
    [GfxElementSymbol]: boolean;
    readonly transformState$: import("@preact/signals-core").Signal<"active" | "idle" | "survival">;
    get gfx(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/controller").GfxController;
    connectedCallback(): void;
    onDragMove: ({ dx, dy, currentBound }: DragMoveContext) => void;
    onDragStart(): void;
    onDragEnd(): void;
    onBoxSelected(_: BoxSelectionContext): void;
    getCSSScaleVal(): number;
    getCSSTransform(): string;
    getRenderingRect(): {
        x: any;
        y: any;
        w: any;
        h: any;
        zIndex: string;
    };
    renderBlock(): unknown;
    renderGfxBlock(): unknown;
    renderPageContent(): unknown;
    scheduleUpdate(): Promise<unknown>;
    toZIndex(): string;
    updateZIndex(): void;
}
export declare function toGfxBlockComponent<Model extends GfxBlockElementModel, Service extends BlockService, WidgetName extends string, B extends typeof BlockComponent<Model, Service, WidgetName>>(CustomBlock: B): B & {
    new (...args: any[]): GfxBlockComponent;
};
