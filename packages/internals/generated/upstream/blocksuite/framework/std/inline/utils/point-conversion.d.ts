import type { DomPoint, TextPoint } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/types";
export declare function nativePointToTextPoint(node: unknown, offset: number): TextPoint | null;
export declare function textPointToDomPoint(text: Text, offset: number, rootElement: HTMLElement): DomPoint | null;
