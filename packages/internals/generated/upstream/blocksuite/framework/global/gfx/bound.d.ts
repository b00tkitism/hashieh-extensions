import { Bound, type IBound } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/gfx/model/bound";
import { type IVec } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/gfx/model/vec";
export declare function getPointsFromBoundWithRotation(bounds: IBound, getPoints?: (bounds: IBound) => IVec[], resPadding?: [number, number]): IVec[];
export declare function getQuadBoundWithRotation(bounds: IBound): DOMRect;
export declare function getBoundWithRotation(bound: IBound): IBound;
/**
 * Returns the common bound of the given bounds.
 * The rotation of the bounds is not considered.
 * @param bounds
 * @returns
 */
export declare function getCommonBound(bounds: IBound[]): Bound | null;
/**
 * Whether a canvas element has no place yet. A group without visible elements
 * and a connector whose end is not there keep the bound `[0,0,0,0]`.
 */
export declare function isUnplacedBound({ x, y, w, h }: IBound): boolean;
/**
 * Like `getCommonBound`, but considers the rotation of the bounds, and leaves
 * out elements without a place, which would stretch the result to the origin.
 * @returns
 */
export declare function getCommonBoundWithRotation(bounds: IBound[]): Bound;
export declare function getBoundFromPoints(points: IVec[]): Bound;
export declare function inflateBound(bound: IBound, delta: number): Bound;
export declare function transformPointsToNewBound<T extends {
    x: number;
    y: number;
}>(points: T[], oldBound: IBound, oldMargin: number, newBound: IBound, newMargin: number): {
    points: T[];
    bound: Bound;
};
