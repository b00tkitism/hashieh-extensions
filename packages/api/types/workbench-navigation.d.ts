import type { Workspace } from "./common.js";

/** Only known native destinations in the active workspace. Use an ID from
 * tags.list or collections.list to open one item. */
export type WorkbenchDestination =
  | { kind: "all" | "trash" | "tags" | "collections" }
  | { kind: "tag" | "collection"; id: string };

export type WorkbenchSidebar = "navigation" | "tools";

/** Persistent open state. Hovering over a collapsed panel is transient. */
export interface WorkbenchSidebarState {
  navigation: boolean;
  tools: boolean;
}

export interface WorkbenchNavigationOptions {
  /** Stop before the native action is dispatched. */
  signal?: AbortSignal;
}

/** Available with env.supports("workbench-navigation"). */
export interface WorkbenchNavigation {
  /** Requires workbench.navigate. Individual tags and collections also
   * require notes.read. Resolves after the active pane accepts the route. */
  open(
    ws: Workspace,
    destination: WorkbenchDestination,
    options?: WorkbenchNavigationOptions,
  ): Promise<void>;
  /** Requires workbench.read. Mobile layouts report unavailable. */
  sidebars(
    ws: Workspace,
    options?: WorkbenchNavigationOptions,
  ): Promise<WorkbenchSidebarState>;
  /** Requires workbench.navigate. Mobile layouts report unavailable. */
  setSidebar(
    ws: Workspace,
    sidebar: WorkbenchSidebar,
    visible: boolean,
    options?: WorkbenchNavigationOptions,
  ): Promise<void>;
}
