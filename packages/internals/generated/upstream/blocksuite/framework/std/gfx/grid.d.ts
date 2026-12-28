import type { IBound } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/gfx/index";
import { GfxExtension } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/extension";
import { GfxBlockElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/gfx-block-model";
import type { GfxModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/model";
import { GfxPrimitiveElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/element-model";
import { GfxLocalElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/local-element-model";
export declare const DEFAULT_GRID_SIZE = 3000;
declare const typeFilters: {
    block: (model: GfxModel | GfxLocalElementModel) => model is GfxBlockElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").GfxCompatibleProps>;
    canvas: (model: GfxModel | GfxLocalElementModel) => model is GfxPrimitiveElementModel<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index").BaseElementProps>;
    local: (model: GfxModel | GfxLocalElementModel) => model is GfxLocalElementModel;
};
export type BuiltInFilterModelMap = {
    block: GfxBlockElementModel;
    canvas: GfxPrimitiveElementModel;
    local: GfxLocalElementModel;
};
export type BuiltInFilterType = keyof typeof typeFilters;
type FilterFunc = (model: GfxModel | GfxLocalElementModel) => boolean;
export declare class GridManager extends GfxExtension {
    static key: string;
    private readonly _elementToGrids;
    private readonly _externalElementToGrids;
    private readonly _externalGrids;
    private readonly _grids;
    get isEmpty(): boolean;
    private _addToExternalGrids;
    private _createExternalGrid;
    private _createGrid;
    private _getExternalGrid;
    private _getGrid;
    private _removeFromExternalGrids;
    private _searchExternal;
    private _toFilterFunc;
    add(element: GfxModel | GfxLocalElementModel): void;
    boundHasChanged(a: IBound, b: IBound): boolean;
    /**
     *
     * @param bound
     * @param strict
     * @param reverseChecking If true, check if the bound is inside the elements instead of checking if the elements are inside the bound
     * @returns
     */
    has(bound: IBound, strict?: boolean, reverseChecking?: boolean, filter?: (model: GfxModel | GfxLocalElementModel) => boolean): boolean;
    remove(element: GfxModel | GfxLocalElementModel): void;
    /**
     * Search for elements in a bound.
     * @param bound
     * @param options
     */
    search<T extends BuiltInFilterType = 'canvas' | 'block'>(bound: IBound, options?: {
        /**
         * If true, only return elements that are completely inside the bound.
         * Default is false.
         */
        strict?: boolean;
        /**
         * If true, return a set of elements instead of an array
         */
        useSet?: false;
        /**
         * Use this to filter the elements, if not provided, it will return blocks and canvas elements by default
         */
        filter?: (T | FilterFunc)[] | FilterFunc;
    }): BuiltInFilterModelMap[T][];
    search<T extends BuiltInFilterType = 'canvas' | 'block'>(bound: IBound, options: {
        strict?: boolean | undefined;
        useSet: true;
        filter?: (T | FilterFunc)[] | FilterFunc;
    }): Set<BuiltInFilterModelMap[T]>;
    update(element: GfxModel | GfxLocalElementModel): void;
    private readonly _disposables;
    unmounted(): void;
    mounted(): void;
}
export {};
