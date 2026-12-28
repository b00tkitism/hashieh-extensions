import { type IVec } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/gfx/model/index";
export declare class Polyline {
    static len(points: IVec[]): number;
    static lenAtPoint(points: IVec[], point: IVec): number;
    static nearestPoint(points: IVec[], point: IVec): IVec;
    static pointAt(points: IVec[], ratio: number): IVec | null;
    static pointAtLen(points: IVec[], len: number): IVec | null;
}
