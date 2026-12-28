import type { Store } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { Layer } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/layer";
import { type GfxBlockElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/gfx-block-model";
import type { GfxModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/model";
import { GfxLocalElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/local-element-model";
import type { SurfaceBlockModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/surface-model";
export declare function getLayerEndZIndex(layers: Layer[], layerIndex: number): number;
export declare function updateLayersZIndex(layers: Layer[], startIdx: number): void;
export declare function getElementIndex(indexable: GfxModel): string;
export declare function ungroupIndex(index: string): string;
export declare function insertToOrderedArray(array: GfxModel[], element: GfxModel): void;
export declare function removeFromOrderedArray(array: GfxModel[], element: GfxModel): void;
export declare enum SortOrder {
    AFTER = 1,
    BEFORE = -1,
    SAME = 0
}
export declare function isInRange(edges: [GfxModel, GfxModel], target: GfxModel): boolean;
export declare function renderableInEdgeless(doc: Store, surface: SurfaceBlockModel, block: GfxBlockElementModel): boolean;
export declare function compareIndex(aIndex: string, bIndex: string): SortOrder;
/**
 * A comparator function for sorting elements in the surface.
 * SortOrder.AFTER means a should be rendered after b and so on.
 * @returns
 */
export declare function compare(a: GfxModel | GfxLocalElementModel, b: GfxModel | GfxLocalElementModel): SortOrder;
