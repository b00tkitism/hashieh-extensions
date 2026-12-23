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
  | {
      kind: "frame";
      bounds: CanvasBounds;
      title?: string;
      /**
       * What moves with the frame when the user drags it: IDs of any canvas
       * elements, including notes, groups and nested frames. Always present
       * when read. An element of a group or mind map belongs to that instead.
       * A locked element can neither join nor leave.
       *
       * On insertion, omit it to take in every unlocked element that lies fully
       * inside the bounds and is not already in another frame, as AFFiNE does
       * when the user draws a frame. Pass `[]` to leave existing elements alone.
       */
      children?: string[];
    };
type CanvasPatch<T> = T extends { kind: string }
  ? Pick<T, "kind"> & Partial<T>
  : never;
/** The kind of the element and the fields to change. */
export type CanvasElementPatch =
  | CanvasPatch<Exclude<CanvasElement, { kind: "frame" }>>
  | (CanvasPatch<Extract<CanvasElement, { kind: "frame" }>> & {
      /** With `bounds`, move the contents by the same distance. They keep their
       * size. Without it, contents stay where they are. */
      moveContents?: boolean;
    });
export interface CanvasRemoval {
  /**
   * Connectors, from anywhere on the canvas, that end at a removed element.
   * `"reject"` (the default) throws `conflict`, `"remove"` deletes them too.
   */
  connectors?: "reject" | "remove";
  /**
   * What is in a removed frame. `"keep"` leaves it on the canvas, in the frame
   * around the removed one if there is one. `"remove"` deletes it, including
   * notes with their text. By default, a frame with contents that are not
   * themselves in the list throws `conflict`.
   */
  contents?: "keep" | "remove";
}
/**
 * Bound to one mounted Edgeless view. Navigation disposes its resources.
 *
 * `ctx.env.supports("canvas-structure")` covers frame `children`, partial
 * updates with `expected`, `removeElements`, the removal options and
 * `orderFrames`.
 */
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
  /** Native shapes, shape-to-shape connectors and frames. Frames come in
   * presentation order. */
  elements(kind?: CanvasElement["kind"]): string[];
  element(id: string): CanvasElement | undefined;
  /**
   * Requires `doc.transact`, like every change below. Changes are visible to
   * later calls in the same transaction, and one Undo reverts them together.
   *
   * As in AFFiNE, a new element or image joins the unlocked frame under its
   * centre, wherever that is when the transaction ends. A new frame is
   * presented after the existing ones.
   */
  insertElement(doc: DocHandle, input: CanvasElement): string;
  /**
   * Fields you leave out, or that already have the value, are not written, so
   * another person's change to them survives. A new `text` or `title` replaces
   * only the part that differs. `children` replaces the whole list; what leaves
   * a frame goes to the frame around it, if any.
   *
   * Pass what `element` returned as `expected` to throw `stale` if the element
   * has changed since. Fields missing from `expected` are not compared.
   *
   * Shapes that are nodes of a mind map throw `conflict`, here and on removal:
   * the editor lays out the map, and removing a node deletes its branch.
   */
  updateElement(
    doc: DocHandle,
    id: string,
    patch: CanvasElementPatch,
    expected?: CanvasElement,
  ): void;
  /**
   * Remove shapes, frames, images and connectors, whatever the connectors join.
   * Everything is checked first: if one element is missing, locked or needs a
   * choice from `options`, nothing is removed.
   */
  removeElements(doc: DocHandle, ids: string[], options?: CanvasRemoval): void;
  removeElement(doc: DocHandle, id: string, options?: CanvasRemoval): void;
  /** Present the listed frames in this order, in the places they hold now.
   * Frames you leave out keep their places. Throws `read_only` if a locked one
   * among them would have to change for that, which only old or conflicting
   * notes can need. */
  orderFrames(doc: DocHandle, ids: string[]): void;
  locked(id: string): boolean;
  /** Axis-aligned outer bounds of elements, including rotated objects. */
  bounds(): { id: string; x: number; y: number; w: number; h: number }[];
  /**
   * Store image bytes before starting a document transaction. Rejects with
   * `stale` if a picked file has changed or gone since.
   */
  storeImage(doc: DocHandle, image: Blob): Promise<string>;
  /** Image mutations require doc.transact and share its Undo boundary. */
  insertImage(doc: DocHandle, image: CanvasImage): string;
  updateImage(doc: DocHandle, id: string, image: CanvasImage): void;
  replaceImageSource(doc: DocHandle, id: string, sourceId: string): void;
  removeImage(
    doc: DocHandle,
    id: string,
    options?: Pick<CanvasRemoval, "connectors">,
  ): void;
}
export interface CanvasAccess {
  current(): Canvas | undefined;
  /** Switch the active view and wait for its canvas. Rejects on navigation. */
  open(options?: { signal?: AbortSignal }): Promise<Canvas>;
  /** Fires when the canvas mounts, unmounts or changes writability. */
  onDidChange(fn: (canvas?: Canvas) => void): Disposable;
}
