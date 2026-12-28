import { Bound, type IBound } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/gfx/index";
import type { BlockModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { Signal } from '@preact/signals-core';
import { LifeCycleWatcher } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/extension/lifecycle-watcher";
import type { BlockStdScope } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/scope/std-scope";
import type { BlockComponent } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/index";
import type { CursorType } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/cursor";
import { GridManager } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/grid";
import { KeyboardController } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/keyboard";
import { LayerManager } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/layer";
import { type PointTestOptions } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/base";
import { GfxBlockElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/gfx-block-model";
import type { GfxModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/model";
import { GfxPrimitiveElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/element-model";
import type { SurfaceBlockModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/surface-model";
import { Viewport } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/viewport";
export declare class GfxController extends LifeCycleWatcher {
    static key: string;
    private readonly _disposables;
    private readonly _surface$;
    readonly cursor$: Signal<CursorType>;
    readonly keyboard: KeyboardController;
    readonly viewport: Viewport;
    get grid(): GridManager;
    get layer(): LayerManager;
    get doc(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").Store;
    get elementsBound(): Bound;
    get gfxElements(): GfxModel[];
    get surface$(): Signal<SurfaceBlockModel | null>;
    get surface(): SurfaceBlockModel | null;
    get surfaceComponent(): BlockComponent | null;
    constructor(std: BlockStdScope);
    deleteElement(element: GfxModel | BlockModel<object> | string): void;
    /**
     * Get a block or element by its id.
     * Note that non-gfx block can also be queried in this method.
     * @param id
     * @returns
     */
    getElementById<T extends GfxModel | BlockModel<object> = GfxModel | BlockModel<object>>(id: string): T | null;
    /**
     * Get elements on a specific point.
     * @param x
     * @param y
     * @param options
     */
    getElementByPoint(x: number, y: number, options: {
        all: true;
    } & PointTestOptions): GfxModel[];
    getElementByPoint(x: number, y: number, options?: {
        all?: false;
    } & PointTestOptions): GfxModel | null;
    /**
     * Query all elements in an area.
     * @param bound
     * @param options
     */
    getElementsByBound(bound: IBound | Bound, options?: {
        type: 'all';
    }): GfxModel[];
    getElementsByBound(bound: IBound | Bound, options: {
        type: 'canvas';
    }): GfxPrimitiveElementModel[];
    getElementsByBound(bound: IBound | Bound, options: {
        type: 'block';
    }): GfxBlockElementModel[];
    getElementsByType(type: string): (GfxModel | BlockModel<object>)[];
    mounted(): void;
    unmounted(): void;
    updateElement(element: GfxModel | string, props: Record<string, unknown>): void;
    fitToScreen(options?: {
        bounds?: Bound[];
        smooth?: boolean;
        padding?: [number, number, number, number];
    }): void;
}
