import type { Disposable } from "./common.js";
import type { DocHandle } from "./docs.js";

export type CanvasPoint = [x: number, y: number];
export type CanvasBounds = [
  x: number,
  y: number,
  width: number,
  height: number,
];
export interface CanvasImage {
  caption: string;
  sourceId: string;
  size: number;
  bounds: CanvasBounds;
}
export interface CanvasViewport {
  center: CanvasPoint;
  zoom: number;
  width: number;
  height: number;
}
/** Position is relative to the shape, in [0,1]. Omit for automatic routing. */
export interface CanvasEndpoint {
  id: string;
  position?: CanvasPoint;
}
export type CanvasElement =
  | {
      kind: "shape";
      shape: "rect" | "ellipse" | "diamond" | "triangle";
      bounds: CanvasBounds;
      text?: string;
      filled?: boolean;
    }
  | {
      kind: "connector";
      source: CanvasEndpoint;
      target: CanvasEndpoint;
      mode?: "straight" | "orthogonal" | "curve";
    }
  | { kind: "frame"; bounds: CanvasBounds; title?: string };
/** Bound to one mounted Edgeless view. Navigation disposes its resources. */
export interface Canvas {
  readonly docId: string;
  readonly workspaceId: string;
  readonly active: boolean;
  readonly readonly: boolean;
  readonly suspended: boolean;
  viewport(): CanvasViewport;
  setViewport(center: CanvasPoint, zoom: number): void;
  onViewportChange(fn: (view: CanvasViewport) => void): Disposable;
  selection(): string[];
  select(ids: string[]): void;
  onSelectionChange(fn: (ids: string[]) => void): Disposable;
  /** Unmodified click or tap on an unlocked element with the selection tool. */
  onActivate(fn: (id: string) => void, flavour?: string): Disposable;
  outlineImages(captionPrefix: string): Disposable;
  /** Mount a sibling overlay. --affine-canvas-inset-top tracks the header. */
  mount(element: HTMLElement): Disposable;
  suspendInput(): Disposable;
  blocks(flavour?: string): string[];
  contains(id: string): boolean;
  /** Native shapes, shape-to-shape connectors and frames. */
  elements(kind?: CanvasElement["kind"]): string[];
  element(id: string): CanvasElement | undefined;
  /** Requires doc.transact. Omitted labels and fill stay unchanged on update. */
  insertElement(doc: DocHandle, input: CanvasElement): string;
  updateElement(doc: DocHandle, id: string, input: CanvasElement): void;
  /** Disconnect attached connectors first. Populated frames are protected. */
  removeElement(doc: DocHandle, id: string): void;
  locked(id: string): boolean;
  /** Axis-aligned outer bounds of elements, including rotated objects. */
  bounds(): { id: string; x: number; y: number; w: number; h: number }[];
  /** Store image bytes before starting a document transaction. */
  storeImage(doc: DocHandle, image: Blob): Promise<string>;
  /** Image mutations require doc.transact and share its Undo boundary. */
  insertImage(doc: DocHandle, image: CanvasImage): string;
  updateImage(doc: DocHandle, id: string, image: CanvasImage): void;
  replaceImageSource(doc: DocHandle, id: string, sourceId: string): void;
  removeImage(doc: DocHandle, id: string): void;
}
export interface CanvasAccess {
  current(): Canvas | undefined;
  /** Switch the active view and wait for its canvas. Rejects on navigation. */
  open(options?: { signal?: AbortSignal }): Promise<Canvas>;
  /** Fires when the canvas mounts, unmounts or changes writability. */
  onDidChange(fn: (canvas?: Canvas) => void): Disposable;
}
