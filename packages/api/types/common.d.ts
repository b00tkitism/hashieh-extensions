export type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { [key: string]: Json };
export interface Disposable {
  dispose(): void;
}
export interface Workspace {
  id: string;
  activeDocId?: string;
}
/**
 * What `workspaces` tells about a workspace. The fields below `activeDocId`
 * are available with `env.supports("workspace-info")`.
 */
export interface WorkspaceInfo extends Workspace {
  /** Missing until this device has learned the name. */
  name?: string;
  /** "local" workspaces exist only on this device and never sync. */
  kind: "local" | "cloud";
  /** Plugins can use it now. */
  open: boolean;
  /** This is a page that shows a published note. */
  shared: boolean;
  /**
   * This account may change the workspace, as far as this device knows. False
   * for workspaces that are not open. Single notes can differ, see
   * `docs.access`.
   */
  writable: boolean;
}
export type Platform = "web" | "mobile" | "desktop" | "android" | "ios";
