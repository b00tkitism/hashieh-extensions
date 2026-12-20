import type { Array as YArray, Map as YMap } from 'yjs';
export declare function stashProp(yMap: YMap<unknown>, prop: string): void;
export declare function stashProp(yMap: YArray<unknown>, prop: number): void;
export declare function popProp(yMap: YMap<unknown>, prop: string): void;
export declare function popProp(yMap: YArray<unknown>, prop: number): void;
