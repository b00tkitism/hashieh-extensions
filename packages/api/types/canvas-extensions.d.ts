import type { Canvas, CanvasBounds, CanvasPoint } from "./canvas.js";
import type { Disposable } from "./common.js";

/** One moment of a pointer. */
export interface CanvasPointerSample {
  /** Where it is on the canvas. */
  point: CanvasPoint;
  /** In [0,1]. 0.5 for a pressed mouse and other devices that do not measure. */
  pressure: number;
}
export interface CanvasPointerEvent extends CanvasPointerSample {
  /**
   * `down`, then any number of `move`, then `up` or `cancel`. After `cancel`,
   * undo or forget what the gesture did: a second finger began to move the
   * canvas, the user pressed Escape or took another tool, or the view closed.
   * `hover` is a mouse or pen that is not pressed, and `leave` when that goes
   * away, for a preview at the pointer.
   */
  phase: "down" | "move" | "up" | "cancel" | "hover" | "leave";
  /** The view that is in use. Mount a preview here, and write with it. */
  canvas: Canvas;
  /** `clientX` and `clientY` in the window. */
  client: CanvasPoint;
  pointerType: "mouse" | "pen" | "touch" | (string & {});
  modifiers: { alt: boolean; ctrl: boolean; meta: boolean; shift: boolean };
  /** The topmost element here. Found only when you read it. */
  readonly hit?: string;
  /** All that happened since the last event, the oldest first. A browser reports
   * once for each frame, so use these for smooth lines. */
  coalesced: CanvasPointerSample[];
}
export interface CanvasToolSpec {
  /** Unique in your plugin: letters, digits, `_`, `.` and `-`. */
  id: string;
  /** The label of the button, for its tooltip and screen readers. */
  title: string;
  /** SVG path data, 24 by 24 view box. */
  icon?: string;
  /** A CSS cursor. The default is `crosshair`. */
  cursor?: string;
  /** The tool changes nothing, for example a ruler, so that it may be used on a
   * read-only canvas. The toolbar is hidden there: call `Canvas.setTool`. */
  readonly?: boolean;
  /**
   * Only the main button and the first finger. Show a preview in an element that
   * you mount during a gesture, and write once at `up`: that makes one Undo step
   * and does not send every step to others.
   */
  onPointer(event: CanvasPointerEvent): void;
  onActivate?(canvas: Canvas): void;
  /** The user has taken another tool, or the view closed. */
  onDeactivate?(): void;
}

export interface CanvasRenderOptions {
  /** Only these, with what is in frames, groups and mind maps. */
  ids?: string[];
  /** The exact area. Without it, the picture is around the elements, with a
   * margin of 16. */
  bounds?: CanvasBounds;
  /**
   * `png` by default. In `svg`, shapes, connectors, strokes and text are drawn
   * as paths and text, with the fonts of the reader; notes, pictures and other
   * blocks are embedded pictures. `pdf` holds pictures, on one page, or one for
   * each frame if `ids` names only frames.
   */
  format?: "png" | "svg" | "pdf";
  /** Pixels for each canvas unit, up to 16. The default is 1. */
  scale?: number;
  /** A CSS colour, a theme variable such as `--affine-background-primary-color`,
   * or `transparent`. The default is the colour of the canvas. */
  background?: string;
  signal?: AbortSignal;
}

export interface CanvasPresentOptions {
  /** Frames in the order to show them. The default is all frames in presentation
   * order, also those that are added later. */
  frames?: string[];
  /** The first one to show. */
  start?: string;
  signal?: AbortSignal;
}
/**
 * Ends when the user leaves it, the view closes or you dispose it. Choosing
 * another tool ends it; full screen stays, so that one can draw on the slide.
 */
export interface CanvasPresentation extends Disposable {
  /** The frame on screen, or nothing once the presentation has ended. */
  readonly current?: string;
  /** `false` if this is the last frame. */
  next(): boolean;
  /** `false` if this is the first frame. */
  previous(): boolean;
  goTo(id: string): void;
  /** Called without a frame when the presentation ends. */
  onDidChange(fn: (id?: string) => void): Disposable;
}

/** What a canvas on screen can do besides holding elements. */
export interface CanvasViewExtensions {
  /** Your own tool that is in use here, see `CanvasAccess.registerTool`. */
  readonly tool?: string;
  /** Take one of your tools, or go back to the selection tool. */
  setTool(id: "default" | (string & {})): void;
  /**
   * Make a picture of the canvas, including parts outside the view.
   * In hosts with canvas-actions, requires notes.read, editor.observe,
   * canvas.export and a separate approval each time. A declined request
   * rejects with AbortError. Pass at most 128 distinct IDs. Rejects with
   * `limit` if the picture would be larger than the browser can hold,
   * `not_downloaded` if an image is missing and `unavailable` if an element
   * cannot be drawn or includes a live embed. Save the picture with
   * `ctx.files`, which works in the mobile apps too.
   */
  render(options?: CanvasRenderOptions): Promise<Blob>;
  /**
   * Show frames with AFFiNE's own presentation, also on a read-only canvas. It
   * goes to full screen where the browser allows that, which needs a click just
   * before. Arrow keys, Escape and Back on Android work as usual. Rejects with
   * `busy` if a presentation is running and `not_found` if there is no frame.
   */
  present(options?: CanvasPresentOptions): Promise<CanvasPresentation>;
}
