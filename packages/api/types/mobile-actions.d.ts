import type { SelectionKind } from "./commands.js";
import type { Disposable, Workspace } from "./common.js";

/** Position only. No selected text, file bytes or block properties. */
export interface MobileSelectionPlace {
  id: string;
  kind: SelectionKind;
  /** UTF-16 units. A whole block uses -1. */
  offset: number;
  length: number;
  revision: string;
}

export type MobileActionTarget = { workspaceId: string } & (
  | { surface: "navigation" | "quick-create" }
  | { surface: "share"; docId: string }
  | {
      surface: "selection";
      docId: string;
      places: readonly MobileSelectionPlace[];
    }
);

export interface MobileAction {
  id: string;
  /** Short localized plain text. */
  title: string;
  surface: MobileActionTarget["surface"];
  /** Only for selection actions that edit the current note. */
  write?: boolean;
  run(target: MobileActionTarget, signal: AbortSignal): void | Promise<void>;
}

/** Feature mobile-actions on mobile, Android and iOS. Use ordinary commands
 * on desktop. Other platforms reject registration with unavailable. */
export interface MobileActions {
  registerAction(ws: Workspace, action: MobileAction): Disposable;
}
