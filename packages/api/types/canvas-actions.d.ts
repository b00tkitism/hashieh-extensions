import type { CanvasElementKind } from "./canvas.js";
import type { Disposable } from "./common.js";

/** Only names supported by this SDK. Private tool settings stay in the app. */
export type CanvasNativeTool =
  | "select" | "pan" | "brush" | "highlighter" | "eraser" | "connector"
  | "shape" | "text" | "note" | "frame" | "template" | "present"
  | "extension" | "other";

export interface CanvasToolState {
  tool: CanvasNativeTool;
  /** Present only for this extension's own active tool. */
  ownTool?: string;
  readonly: boolean;
  editing: boolean;
  selection: string[];
  /** A frame can be absent while the presentation is starting. */
  presentation: { frameId?: string } | null;
}

export type CanvasToolUpdate =
  | {
      status: "ready";
      state: CanvasToolState;
      changes: ("initial" | "tool" | "selection" | "editing" | "readonly"
        | "present" | "frame" | "end")[];
    }
  | { status: "unavailable"; code: "offline" | "timeout" | "permission_denied"
        | "limit" | "unavailable" };

export interface CanvasActionTarget {
  workspaceId: string;
  docId: string;
  ids: string[];
  /** Stops when the registration, canvas or access session ends. */
  signal: AbortSignal;
}

type CanvasMenuEntry = {
  /** Unique within this extension on this canvas. */
  id: string;
  /** A short, localized plain-text label. */
  title: string;
  /** All selected elements must match. By default any native element matches. */
  kinds?: CanvasElementKind[];
};

export type CanvasAction = CanvasMenuEntry & (
  | {
      placement: "selection" | "frame";
      /** Requires workspace.write and unlocked editable targets. */
      write?: boolean;
      run(target: CanvasActionTarget): void | Promise<void>;
    }
  | {
      placement: "export";
      format: "png" | "svg" | "pdf";
      /** Requires canvas.export. Called only after approval and rechecking access. */
      run(target: CanvasActionTarget & { file: Blob }): void | Promise<void>;
    }
);

/** Check for canvas-actions. These methods require notes.read and editor.observe.
 * Each registration belongs to this editor and ends when the handle closes.
 * Cloud actions need an online answer for the note. */
export interface CanvasActions {
  toolState(options?: { signal?: AbortSignal }): Promise<CanvasToolState>;
  watchTools(
    listener: (event: CanvasToolUpdate) => void,
    options?: { signal?: AbortSignal },
  ): Disposable;
  registerAction(action: CanvasAction): Disposable;
}
