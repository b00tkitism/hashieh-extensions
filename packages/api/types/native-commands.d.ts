import type { Workspace } from "./common.js";
import type {
  WorkbenchDestination,
  WorkbenchSidebar,
  WorkbenchSidebarState,
} from "./workbench-navigation.js";

/** Only these versioned identifiers have stable arguments and results. */
export type NativeCommandRequest =
  | { id: "workbench.open.v1"; destination: WorkbenchDestination }
  | { id: "workbench.sidebar.v1"; sidebar: WorkbenchSidebar; visible: boolean }
  | { id: "workbench.sidebarState.v1" }
  | { id: "workbench.search.v1" };

export type NativeCommandId = NativeCommandRequest["id"];

export interface NativeCommandDescription {
  id: NativeCommandId;
  /** Localized name for a control. */
  title: string;
}

export type NativeCommandResult =
  | { id: "workbench.open.v1"; status: "opened" }
  | { id: "workbench.sidebar.v1"; sidebar: WorkbenchSidebar; visible: boolean }
  | ({ id: "workbench.sidebarState.v1" } & WorkbenchSidebarState)
  | { id: "workbench.search.v1"; status: "opened" };

export type NativeCommandAvailability =
  | { available: true }
  | {
      available: false;
      /** Localized, with no private target information. */
      message: string;
      reason:
        | "permission_denied"
        | "missing_capability"
        | "not_found"
        | "unavailable"
        | "closed"
        | "busy"
        | "offline"
        | "timeout"
        | "stale";
    };

export interface NativeCommandOptions {
  /** Stop a pending operation before the host acts. */
  signal?: AbortSignal;
}

export interface NativeCommands {
  /** A snapshot of supported IDs. Use availability for this workspace. */
  list(): NativeCommandDescription[];
  /** Does not close dialogs, navigate or interrupt a pending command. */
  availability(
    ws: Workspace,
    request: NativeCommandRequest,
    options?: NativeCommandOptions,
  ): Promise<NativeCommandAvailability>;
  /** Rechecks access and the target. An earlier availability result grants nothing. */
  run<R extends NativeCommandRequest>(
    ws: Workspace,
    request: R,
    options?: NativeCommandOptions,
  ): Promise<Extract<NativeCommandResult, { id: R["id"] }>>;
}
