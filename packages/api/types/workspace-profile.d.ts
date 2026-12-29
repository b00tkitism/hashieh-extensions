import type { WorkspaceRole } from "./access.js";
import type { Workspace } from "./common.js";

export type WorkspaceIcon =
 | { status:"absent"|"omitted"|"unavailable" }
 | { status:"ready";png:Blob };

export interface WorkspaceProfile {
 id:string;
 kind:"local"|"cloud";
 name:string;
 icon:WorkspaceIcon;
 role:WorkspaceRole;
 isOwner:boolean;
 /** Whether the current account can edit using native settings. */
 canEdit:boolean;
 /** Cloud switches after server defaults, independent of subscription
  * features and extension grants. No server policy applies on this device. */
 settings:{publicSharing:boolean;urlPreview:boolean;ai:boolean;documentEmbedding:boolean}|null;
}

/** Check workspace-profile before use. Current workspace only. */
export interface WorkspaceProfiles {
 /** Requires workspaces.profile. Opt in to a PNG thumbnail up to 128px.
  * A cloud profile also requires permission to read workspace settings. */
 profile(ws:Workspace,options?:{includeIcon?:boolean; signal?:AbortSignal}):Promise<WorkspaceProfile>;
 /** Requires workspaces.profile and settings.open. The user decides which
  * edits to make and saves through the native settings panel. */
 requestProfileSettings(ws:Workspace,options?:{signal?:AbortSignal}):Promise<{status:"opened"}>;
}
