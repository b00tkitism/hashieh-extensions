import type { Workspace } from "./common.js";

export type NativeActionKind = "tray" | "deepLink" | "shortcut";

export interface NativeActionAvailability {
  readonly tray: boolean;
  readonly badge: boolean;
  readonly deepLink: boolean;
  readonly shortcut: boolean;
  readonly sharedFile: boolean;
}

export interface NativeActionOptions {
  /** Aborting also releases a registered action or badge. */
  readonly signal?: AbortSignal;
}

export interface NativeActionRequest extends NativeActionOptions {
  readonly kind: NativeActionKind;
  /** An active, application-scoped command of this extension. */
  readonly commandId: string;
}

export interface NativeActionHandle {
  /** Present only for approved deep links. Requests with extra data are ignored. */
  readonly url?: string;
  /** Aborted when the action is released by its owner, host or platform. */
  readonly signal: AbortSignal;
  dispose(): void;
}

export interface NativeActions {
  /** Platform support. A specific request can still be declined or unavailable. */
  availability(): Promise<NativeActionAvailability>;
  /** Requires native.actions. Returns null when the user declines. */
  requestAction(
    ws: Workspace,
    request: NativeActionRequest,
  ): Promise<NativeActionHandle | null>;
  /** Request a count from 1 to 99. Dispose the handle to release it. Requires native.actions. */
  requestBadge(
    ws: Workspace,
    count: number,
    options?: NativeActionOptions,
  ): Promise<NativeActionHandle | null>;
  /** Request one file shared with the Android app. Null if absent or declined. Requires files.shared. */
  requestSharedFile(
    ws: Workspace,
    options?: NativeActionOptions,
  ): Promise<File | null>;
}
