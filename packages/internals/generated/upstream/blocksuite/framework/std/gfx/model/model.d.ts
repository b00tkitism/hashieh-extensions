import type { GfxGroupCompatibleInterface } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/base";
import type { GfxBlockElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/gfx-block-model";
import { type GfxGroupLikeElementModel, GfxPrimitiveElementModel } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/gfx/model/surface/element-model";
export type GfxModel = GfxBlockElementModel | GfxPrimitiveElementModel;
export type GfxGroupModel = (GfxGroupCompatibleInterface & GfxBlockElementModel) | GfxGroupLikeElementModel;
export declare const isPrimitiveModel: (model: GfxModel) => model is GfxPrimitiveElementModel;
