import type { CanvasActions } from "./canvas-actions.js";
import type { ChangeSource } from "./changes.js";
import type {
  CanvasToolSpec,
  CanvasViewExtensions,
} from "./canvas-extensions.js";
import type { CustomProperties } from "./custom-blocks.js";
import type { Disposable } from "./common.js";
import type { DocHandle } from "./docs.js";
import type { CanvasEmbed } from "./native-embeds.js";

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
/**
 * `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(…)`, `rgba(…)`, `transparent`, or the
 * name of a theme variable such as `--affine-palette-line-blue`. A pair gives
 * each theme its own colour, as the colours in the editor's toolbar do.
 */
export type CanvasColor = string | { light: string; dark: string };
export interface CanvasLineStyle {
  stroke?: CanvasColor;
  strokeWidth?: number;
  strokeStyle?: "solid" | "dash" | "none";
}
export interface CanvasTextStyle {
  color?: CanvasColor;
  fontSize?: number;
  textAlign?: "left" | "center" | "right";
}
export interface CanvasShapeStyle extends CanvasLineStyle, CanvasTextStyle {
  /** Below 1, a part of the shorter side. From 1, canvas units. */
  radius?: number;
  /**
   * Also fills the shape, or not if `transparent`, unless you set `filled`. A
   * shape that is not filled still has a colour here, so give `filled` as well
   * if you send its whole style back.
   */
  fill?: CanvasColor;
}
/**
 * An end of a connector. `id` joins it to an element: a shape, text, note,
 * frame, group, image or any other block. Connectors, brush strokes and
 * highlighter strokes cannot be endpoints.
 * `position` is relative to that element, in [0,1]; omit it for automatic
 * routing. `at` is a free point on the canvas.
 */
export type CanvasEndpoint =
  | { id: string; position?: CanvasPoint; at?: undefined }
  | { at: CanvasPoint; id?: undefined; position?: undefined };
export type CanvasArrow = "none" | "arrow" | "triangle" | "circle" | "diamond";
export interface CanvasMindMapNode {
  /** The shape of the node. New nodes have none. */
  id?: string;
  text: string;
  children?: CanvasMindMapNode[];
}
/**
 * What every element has when it is read. Both are accepted when you send a
 * value back. A new element ignores them, and an update that would change them
 * throws `invalid`: use `arrange`, or the `children` of a frame or group.
 */
interface CanvasPlace {
  /** By itself or by what it is in. Always set when read. */
  locked?: boolean;
  /** The frame, group or mind map that directly holds the element. */
  parent?: string;
}
interface CanvasTurn {
  /** Degrees, clockwise around the centre. `bounds` are those before that. */
  rotate?: number;
}
/**
 * `style` holds what the element has a value for. A native value that the SDK
 * cannot describe is left out when read, and kept by an update that does not
 * name the field.
 */
export type CanvasElement =
  | ({
      kind: "shape";
      shape: "rect" | "ellipse" | "diamond" | "triangle";
      bounds: CanvasBounds;
      text?: string;
      filled?: boolean;
      style?: CanvasShapeStyle;
    } & CanvasTurn &
      CanvasPlace)
  | ({
      kind: "connector";
      source: CanvasEndpoint;
      target: CanvasEndpoint;
      mode?: "straight" | "orthogonal" | "curve";
      /** An empty text removes the label. */
      label?: string;
      startArrow?: CanvasArrow;
      endArrow?: CanvasArrow;
      /** `color`, `fontSize` and `textAlign` are those of the label. */
      style?: CanvasLineStyle & CanvasTextStyle;
    } & CanvasPlace)
  | ({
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
      style?: { fill?: CanvasColor };
    } & CanvasPlace)
  | ({
      /** Lines break at the width. The height follows the text. */
      kind: "text";
      bounds: CanvasBounds;
      text: string;
      style?: CanvasTextStyle;
    } & CanvasTurn &
      CanvasPlace)
  | ({
      kind: "group";
      /** At least one. They must come from the same frame or group. */
      children: string[];
      title?: string;
      /** Follow the elements. An update with the same size moves them. */
      bounds?: CanvasBounds;
    } & CanvasPlace)
  | ({
      kind: "brush";
      /** Canvas coordinates, with the pen pressure in [0,1] if known. */
      points: (CanvasPoint | [x: number, y: number, pressure: number])[];
      /** Around the points and the width of the line. Ignored on insertion. An
       * update with new bounds moves and scales the points. */
      bounds?: CanvasBounds;
      style?: Pick<CanvasLineStyle, "stroke" | "strokeWidth">;
    } & CanvasTurn &
      CanvasPlace)
  | ({
      /** A native translucent stroke. Use canvas coordinates as for a brush. */
      kind: "highlighter";
      points: (CanvasPoint | [x: number, y: number, pressure: number])[];
      bounds?: CanvasBounds;
      style?: Pick<CanvasLineStyle, "stroke" | "strokeWidth">;
    } & CanvasTurn &
      CanvasPlace)
  | ({
      /** A text box containing native blocks. */
      kind: "edgeless-text";
      bounds: CanvasBounds;
      /** On insertion choose text (one paragraph per line) or an equation. */
      text?: string;
      latex?: string;
      /** On read, block IDs in order. Change their content through DocHandle. */
      children?: string[];
      wrap?: boolean;
      style?: Pick<CanvasTextStyle, "color" | "textAlign">;
    } & CanvasTurn &
      CanvasPlace)
  | ({
      /** Supply the key of a file stored or read in this workspace session.
       * Placement requires storage, notes.read and workspace.write. */
      kind: "attachment";
      bounds: CanvasBounds;
      sourceId: string;
      name: string;
      caption?: string;
      /** Size and media type are taken from the file. */
      size?: number;
      mime?: string;
    } & CanvasTurn &
      CanvasPlace)
  | ({
      /** Placement only. Use ctx.nativeEmbeds to inspect, insert or change the source. */
      kind: "embed";
      bounds: CanvasBounds;
      flavour: CanvasEmbed["flavour"];
    } & CanvasTurn &
      CanvasPlace)
  | ({
      kind: "mindmap";
      /** On insertion, only the position counts: the nodes decide the size. An
       * update with the same size moves the map. */
      bounds: CanvasBounds;
      /**
       * On update, nodes with an `id` keep their shape and can change text,
       * order and parent. Nodes without one are new, and those you leave out are
       * deleted. The root stays the same node.
       */
      root: CanvasMindMapNode;
      layout?: "right" | "left" | "balance";
      /** One of the four styles in the editor's toolbar. */
      theme?: number;
    } & CanvasPlace)
  | ({
      kind: "note";
      bounds: CanvasBounds;
      /** Only on insertion: one paragraph for each line. Add other blocks to the
       * new note with `DocHandle.insertBlock`, in the same transaction. */
      text?: string;
      /** Only when read: the blocks directly in the note. */
      children?: string[];
      style?: { fill?: CanvasColor };
    } & CanvasPlace)
  | ({
      /**
       * Your own element: a block that you registered with `canvas`. The user
       * selects, moves, resizes, connects, groups, copies and deletes it like any
       * other. The document stores it as a note with the text, so AFFiNE without
       * your plugin shows that text, and other plugins read a note. It is a note
       * for you as well once the user has added other lines to it.
       */
      kind: "custom";
      flavour: string;
      /** Only when read: the block, for methods of `DocHandle`. */
      block?: string;
      /** Fields that you leave out get their default. */
      props: CustomProperties;
      /** What is shown without the plugin, see `CustomBlock.text`. */
      text: string;
      bounds: CanvasBounds;
    } & CanvasPlace)
  | ({
      /**
       * Anything else, so that nothing on the canvas is hidden: images
       * and what AFFiNE adds later. It can be moved, resized, connected, put in
       * frames and groups, arranged and removed, but not created.
       */
      kind: "unsupported";
      /** A block flavour such as `affine:image`, or a native element type. */
      type: string;
      bounds?: CanvasBounds;
    } & CanvasTurn &
      CanvasPlace);
export type CanvasElementKind = CanvasElement["kind"];
type CanvasPatch<T> = T extends { kind: string }
  ? Pick<T, "kind"> & Partial<T>
  : never;
/** The kind of the element and the fields to change. In `style`, too, only the
 * fields you give are changed. */
export type CanvasElementPatch =
  | CanvasPatch<Exclude<CanvasElement, { kind: "frame" | "custom" }>>
  /** `props` too can have only the fields to change. */
  | (CanvasPatch<Omit<Extract<CanvasElement, { kind: "custom" }>, "props">> & {
      props?: Partial<CustomProperties>;
    })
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
export interface CanvasQuery {
  /** Elements whose outer bounds touch this area. */
  bounds?: CanvasBounds;
  /** Elements that a click here could mean. An unfilled shape counts only near
   * its outline and text. */
  point?: CanvasPoint;
  kinds?: CanvasElementKind[];
  limit?: number;
}
export interface CanvasArrangement {
  /** Among the elements in the same frame, group or canvas. Several elements
   * keep their order. */
  order?: "front" | "back" | "forward" | "backward";
  /** `true` puts the elements, at least one, into a new group, `false` takes groups apart. */
  group?: boolean;
  /** Lock or unlock. The contents of a frame or group are locked with it. */
  locked?: boolean;
}
export interface CanvasElementsChange {
  added: string[];
  /** Includes connectors that follow a moved element, and groups whose contents
   * changed. */
  changed: string[];
  removed: string[];
  source: ChangeSource;
  /** The plugin that wrote, if `source` is `"plugin"`. */
  origin?: string;
  /** Your own change. Do not answer it with another one. */
  self: boolean;
}
export type CanvasReadonlyReason =
  | "permission"
  /** The user has switched the document to read-only. */
  | "user-mode"
  /** On a phone the user has turned off Settings, Experimental features,
   * Enable Edgeless Editing. */
  | "mobile-editing-disabled"
  /** A published page. */
  | "shared"
  | "trash";
export interface CanvasMountOptions {
  /**
   * `"screen"` (the default) places the element over the whole canvas view.
   * `"canvas"` moves and scales it with the canvas: give it
   * `position: absolute` and use canvas coordinates as `left`, `top`, `width`
   * and `height` in pixels.
   */
  space?: "screen" | "canvas";
  /**
   * Gestures on the overlay that still move the canvas: the wheel, zooming with
   * two fingers or Ctrl and wheel, and panning with two fingers or the middle
   * button. When a second finger starts one, your element gets
   * `pointercancel`. By default the overlay keeps them all. With
   * `pointer-events: none`, an overlay is not in the way of anything.
   */
  passthrough?: ("wheel" | "pinch" | "pan")[];
}
/**
 * What a canvas holds. `Canvas` has it for the view on screen, and
 * `DocHandle.canvas` for any loaded document: in Page mode, or not on screen at
 * all. So a command need not switch the view of the user to add a diagram.
 */
export interface CanvasContent {
  /** Blocks on the canvas itself: images, frames and embeds. Notes are not
   * among them, use `elements("note")`. */
  blocks(flavour?: string): string[];
  /** Whether this is a native element or one of `blocks`. Not for notes. */
  contains(id: string): boolean;
  /** Everything on the canvas, in no particular order. Frames come in
   * presentation order. */
  elements(kind?: CanvasElementKind): string[];
  /** A copy. Nothing if the element is gone, or its data is damaged. */
  element(id: string): CanvasElement | undefined;
  /**
   * Find elements with the index of the editor, topmost first. This is much
   * faster than reading all of them. In a transaction, it knows what you have
   * already changed. Without an editor there is no index: every element is
   * looked at, `point` uses outer bounds, and elements in frames and groups are
   * ordered by their own position alone.
   */
  query(options?: CanvasQuery): { id: string; element: CanvasElement }[];
  /**
   * Reports which elements changed, at most once for each frame and author.
   * While the user drags, resizes or rotates, it reports every step, although
   * others receive the change only at the end. `DocHandle.onDidChange` names
   * just the canvas block for the same changes.
   */
  onDidChangeElements(fn: (event: CanvasElementsChange) => void): Disposable;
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
   * the editor lays out the map. Update the `root` of the map instead.
   */
  updateElement(
    doc: DocHandle,
    id: string,
    patch: CanvasElementPatch,
    expected?: CanvasElement,
  ): void;
  /**
   * Remove elements of any kind, a group or mind map with all it holds. The
   * note with the text of the page throws `conflict`, but goes with a frame or
   * group whose contents you remove.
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
  /**
   * Change the drawing order, group or lock elements. All are done in this
   * order if you ask for several. Returns the new group. A locked element throws
   * `read_only`, except when you unlock it.
   */
  arrange(
    doc: DocHandle,
    ids: string[],
    change: CanvasArrangement,
  ): string | undefined;
  /** Whether the element cannot be changed. Also `true` if it does not exist. */
  locked(id: string): boolean;
  /** Axis-aligned outer bounds of everything on the canvas, including notes,
   * rotated objects and the labels of connectors. */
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
/**
 * Bound to one mounted Edgeless view. Navigation disposes its resources.
 *
 * `ctx.env.supports("canvas-structure")` covers frame `children`, partial
 * updates with `expected`, `removeElements`, the removal options and
 * `orderFrames`. `"canvas-elements"` covers styles, the kinds after `frame`,
 * free connector ends, `query`, `arrange`, `toCanvas`, `toClient`, the options
 * of `mount` and `onViewportChange`, and `readonlyReason`. `"canvas-events"`
 * covers `onDidChangeElements`, and `"doc-canvas"` `DocHandle.canvas`.
 */
export interface Canvas extends CanvasContent, CanvasViewExtensions, CanvasActions {
  readonly docId: string;
  readonly workspaceId: string;
  readonly active: boolean;
  readonly readonly: boolean;
  /** Why `readonly` is set. `CanvasAccess.onDidChange` fires when it changes. */
  readonly readonlyReason?: CanvasReadonlyReason;
  readonly suspended: boolean;
  viewport(): CanvasViewport;
  /** `animate` moves there smoothly, unless the user prefers less motion. */
  setViewport(
    center: CanvasPoint,
    zoom: number,
    options?: { animate?: boolean },
  ): void;
  /** With `throttle: "frame"`, at most once before each frame. Otherwise for
   * every step, at once. */
  onViewportChange(
    fn: (view: CanvasViewport) => void,
    options?: { throttle?: "frame" | "none" },
  ): Disposable;
  /** From `clientX` and `clientY` of an event to the canvas. Correct also where
   * the app shows the editor scaled. */
  toCanvas(client: CanvasPoint): CanvasPoint;
  toClient(point: CanvasPoint): CanvasPoint;
  selection(): string[];
  select(ids: string[]): void;
  onSelectionChange(fn: (ids: string[]) => void): Disposable;
  /** Unmodified click or tap on an unlocked element with the selection tool.
   * `flavour` limits it to blocks of that kind, and so excludes shapes,
   * connectors and other native elements. Return true if your plugin opens
   * something for it: a double click then does not also open the app's own
   * preview. Older hosts ignore the result. */
  onActivate(fn: (id: string) => unknown, flavour?: string): Disposable;
  outlineImages(captionPrefix: string): Disposable;
  /**
   * Mount an element over the canvas. It is above everything on the canvas and
   * cannot go between elements. Overlays lie in the order they were mounted, so
   * use `z-index` only within your own. `--affine-canvas-inset-top` tracks the
   * height of the header over the canvas.
   */
  mount(element: HTMLElement, options?: CanvasMountOptions): Disposable;
  suspendInput(): Disposable;
}
export interface CanvasAccess {
  current(): Canvas | undefined;
  /** Switch the active view and wait for its canvas. Rejects on navigation. */
  open(options?: { signal?: AbortSignal }): Promise<Canvas>;
  /** Fires when the canvas mounts, unmounts or changes writability. */
  onDidChange(fn: (canvas?: Canvas) => void): Disposable;
  /**
   * Put a tool into the toolbar of every canvas, also those that open later. The
   * tools of all plugins share one button, which opens a menu if there are
   * several. Disposing it ends what the tool is doing. The features
   * `"canvas-tools"`, `"canvas-render"` and `"canvas-present"` say whether the
   * host has this, `Canvas.render` and `Canvas.present`. Check `canvas-actions`
   * and the `canvas.export` permission for reviewed rendering in SDK 1.1.
   */
  registerTool(spec: CanvasToolSpec): Disposable;
}
