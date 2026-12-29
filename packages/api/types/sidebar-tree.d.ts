import type { Disposable, Workspace } from "./common.js";

/** Only extension-authored IDs and the ID of an explicitly chosen note can
 * reach an owned command. No native drag payload or note content is sent. */
export type SidebarActionTarget = {
  workspaceId: string;
  treeId: string;
  itemId: string;
} & (
  | { kind: "open" | "action" }
  | { kind: "drop"; sourceId: string }
  | { kind: "note"; docId: string }
);

export interface SidebarTreeItem {
  /** Stable and unique throughout the tree. */
  id: string;
  label: string;
  /** A path in the same 24 × 24 view box as a command icon. */
  icon?: string;
  count?: number;
  badge?: string;
  children?: readonly SidebarTreeItem[];
  /** Initial state until the user expands or collapses this branch. */
  expanded?: boolean;
  /** An ordinary command of this extension. Register its handler first. */
  command?: string;
  /** Up to four more commands shown with their own titles. */
  actions?: readonly string[];
  /** Offer this item as a source within this tree. */
  draggable?: boolean;
  /** Command for an item dropped here from the same tree. */
  drop?: string;
  /** Command for a native note drop or "Use current note". Requires notes.read. */
  dropNote?: string;
}

export interface SidebarTree {
  id: string;
  label: string;
  items: readonly SidebarTreeItem[];
}

export interface SidebarTreeHandle extends Disposable {
  /** Replace the entries together. Stable IDs preserve branch expansion. */
  update(items: readonly SidebarTreeItem[]): void;
}

export interface SidebarTrees {
  /** Requires env.supports("sidebar-tree"). Lives in the main sidebar and
   * the mobile Plugins sheet until the workspace closes or the owner stops. */
  registerSidebarTree(ws: Workspace, tree: SidebarTree): SidebarTreeHandle;
}
