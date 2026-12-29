import type { Workspace } from "./common.js";

export interface CloudCapacity {
 capacityBytes:number;
 usedBytes:number;
 /** Zero at or above capacity. */
 remainingBytes:number;
 /** Limit on an individual upload, before considering free space. */
 maxAttachmentBytes:number;
}

export interface WorkspaceStorageLimits {
 account: CloudCapacity;
 workspace:CloudCapacity & {sharesOwnerCapacity:boolean;readOnly:boolean};
}

/** Check workspace-limits first. An active cloud workspace and the
 * storage.limits grant are required. No local or offline estimates. */
export interface WorkspaceLimits {
 storageLimits(ws:Workspace, options?:{signal?:AbortSignal}):Promise<WorkspaceStorageLimits>;
}
