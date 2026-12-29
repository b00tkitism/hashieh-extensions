import type { Workspace } from "./common.js";

export interface WorkbenchPane {
  /** Opaque, valid only with this version of the layout. */
  id: string;
  kind: "all" | "trash" | "tags" | "collections" | "document";
  docId?: string;
  active: boolean;
  /** Share of the width in the current tab. */
  fraction?: number;
}

export interface WorkbenchTab {
  id: string;
  active: boolean;
  pinned: boolean;
  panes: WorkbenchPane[];
}

export interface WorkbenchLayout {
  version: string;
  desktop: boolean;
  tabs: WorkbenchTab[];
}

export type WorkbenchLayoutChange = { version: string } & (
  | { action: "focusPane" | "split" | "closePane"; paneId: string }
  | { action: "movePane"; paneId: string; before: string | null }
  | { action: "resize"; paneId: string; fraction: number }
  | { action: "focusTab" | "closeTab"; tabId: string }
  | { action: "moveTab"; tabId: string; before: string | null }
);

export interface WorkbenchLayouts {
  /** Requires workbench.read and notes.read. Read again after any change. */
  layout(
    ws: Workspace,
    options?: { signal?: AbortSignal },
  ): Promise<WorkbenchLayout>;
  /** Requires workbench.manage and the desktop app. A close asks the user. */
  changeLayout(
    ws: Workspace,
    change: WorkbenchLayoutChange,
    options?: { signal?: AbortSignal },
  ): Promise<{ status: "applied" | "cancelled" }>;
}
