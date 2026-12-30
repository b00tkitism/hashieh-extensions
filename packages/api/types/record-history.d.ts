import type { Workspace } from "./common.js";
import type { RecordData, RecordKey } from "./structured-records.js";
import type { RecordPage,RecordQuery } from "./record-query.js";

export interface RecordEvent extends RecordKey {
  eventId: string;
  operationId: string;
  origin?: string;
  actor: string;
  /** UTC milliseconds. Use the cursor, never the timestamp, for ordering. */
  at: number;
  action: "create" | "update" | "delete";
  /** Historical snapshots have read-only revisions. */
  before: RecordData | null;
  after: RecordData | null;
}
export interface RecordEventPage {
  cursor: string;
  events: RecordEvent[];
  more: boolean;
}
export type RecordReplay = ({status:"page"} & RecordEventPage) | {status:"gap"};
export interface RecordQueryChange {
  page: RecordPage;
  /** IDs entering or changing in this page. */
  changed: string[];
  /** IDs that left the page. These may have moved or become inaccessible. */
  removed: string[];
}
export type RecordStop = "disposed"|"cancelled"|"stale"|"gap"|"offline"|"closed"|"permission_denied"|"unavailable"|"failed";
export interface RecordSubscription {
  /** The last acknowledged event cursor or query snapshot. */
  readonly cursor: string|undefined;
  readonly muted: boolean;
  readonly closed: Promise<RecordStop>;
  mute(value:boolean): void;
  dispose(): void;
}
export interface RecordHistory {
  /** Connected workspaces only. Omit after to start at the oldest retained event. Use tail alone or with id for an empty page at the current position. */
  history(ws:Workspace,type:string,query?:{id?:string;after?:string;first?:number;tail?:boolean},options?:{signal?:AbortSignal}):Promise<RecordReplay>;
  /** Deliver changes after this cursor, or start at the current position. The host waits for the listener before advancing. */
  subscribe(ws:Workspace,type:string,selection:{id?:string;after?:string},listener:(page:RecordEventPage)=>void|Promise<void>,options?:{signal?:AbortSignal}):RecordSubscription;
  /** The initial page and subsequent changes to this bounded window. */
  watchQuery(ws:Workspace,type:string,query:Omit<RecordQuery,"after"|"snapshot"|"groupAfter">,listener:(change:RecordQueryChange)=>void|Promise<void>,options?:{signal?:AbortSignal}):RecordSubscription;
}
