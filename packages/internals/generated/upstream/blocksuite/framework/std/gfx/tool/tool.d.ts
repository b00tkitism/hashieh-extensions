import { type Container } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index";
import { DisposableGroup } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/disposable/index";
import { Extension } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { PointerEventState } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/index";
import type { GfxController } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/controller";
import type { ToolEventTarget } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/tool/tool-controller";
export declare abstract class BaseTool<Option = Record<string, unknown>> extends Extension {
    readonly gfx: GfxController;
    static toolName: string;
    private readonly eventTarget;
    activatedOption: Option;
    addHook: ToolEventTarget['addHook'];
    /**
     * The `disposable` will be disposed when the tool is unloaded.
     */
    protected readonly disposable: DisposableGroup;
    get active(): boolean;
    get allowDragWithRightButton(): boolean;
    get controller(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/tool/tool-controller").ToolController;
    get doc(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").Store;
    get std(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockStdScope;
    get toolName(): string;
    constructor(gfx: GfxController);
    static setup(di: Container): void;
    /**
     * Called when the tool is activated.
     * @param _ - The data passed as second argument when calling `ToolController.use`.
     */
    activate(_: Option): void;
    click(_: PointerEventState): void;
    contextMenu(_: PointerEventState): void;
    /**
     * Called when the tool is deactivated.
     */
    deactivate(): void;
    doubleClick(_: PointerEventState): void;
    dragEnd(_: PointerEventState): void;
    dragMove(_: PointerEventState): void;
    dragStart(_: PointerEventState): void;
    /**
     * Called when the tool is registered.
     */
    mounted(): void;
    pointerDown(_: PointerEventState): void;
    pointerMove(_: PointerEventState): void;
    pointerOut(_: PointerEventState): void;
    pointerUp(_: PointerEventState): void;
    tripleClick(_: PointerEventState): void;
    /**
     * Called when the tool is unloaded, usually when the whole `ToolController` is destroyed.
     */
    unmounted(): void;
}
export declare const ToolIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<BaseTool<Record<string, unknown>>> & (<U extends BaseTool<Record<string, unknown>> = BaseTool<Record<string, unknown>>>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export type ToolType<T extends BaseTool = BaseTool> = {
    new (gfx: GfxController): T;
    toolName: string;
};
export type ToolOptions<T extends BaseTool> = T extends BaseTool<infer O> ? O : never;
export type ToolOptionWithType<T extends BaseTool = BaseTool> = {
    toolType?: ToolType<T>;
    options?: ToolOptions<T>;
};
