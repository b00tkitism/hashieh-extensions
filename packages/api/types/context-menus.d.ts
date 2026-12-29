import type { Disposable, Workspace } from "./common.js";
import type { WorkbenchTab } from "./workbench-layout.js";

export type SidebarSection="favorites"|"organize"|"tags"|"collections";
export type ContextMenuTarget = { workspaceId:string } & (
 | {menu:"tag"|"collection"|"folder";id:string}
 | {menu:"sidebar";section:SidebarSection}
 | {menu:"tab";version:string;tab:WorkbenchTab;paneId:string}
);

export interface ContextMenuAction {
 /** Unique within this extension and menu. */
 id:string;
 title:string;
 menu:ContextMenuTarget["menu"];
 /** Called only after a user action and a fresh access check. */
 run(target:ContextMenuTarget, signal:AbortSignal):void|Promise<void>;
}

export interface ContextMenus {
 /** Check context-menus first. The tab menu is desktop only. */
 registerMenuAction(ws:Workspace, action:ContextMenuAction):Disposable;
}
