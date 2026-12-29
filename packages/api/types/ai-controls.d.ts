/** One dispatched generation or semantic search. No message content, tools,
 * notes, chat sessions or model credentials are included. */
export interface AIUsageRecord {
  readonly extensionId: string;
  readonly version: string;
  /** Dispatch time, in milliseconds since the Unix epoch. */
  readonly at: number;
  readonly kind: "text" | "chat" | "search";
  /** A request that lacks a recorded outcome stays at "started". */
  readonly status: "started" | "complete" | "failed" | "cancelled";
  /** Managed model ID, or null when the route is automatic. */
  readonly model: string | null;
}

/** Applies to this extension and account across workspaces on this device. */
export interface AIControlState {
  /** Maximum dispatched requests each UTC day, including stopped attempts. */
  readonly dailyLimit: number;
  readonly requestsToday: number;
  /** Next reset time, in milliseconds since the Unix epoch. */
  readonly resetsAt: number;
  /** Null allows the host's automatic or preferred model. An explicit list
   * excludes semantic search, which has no selectable model. */
  readonly approvedModels: readonly string[] | null;
  /** The latest 100 attempts, newest first. */
  readonly usage: readonly AIUsageRecord[];
}

export interface AIControls {
  /** Read your own local allowance and history. Requires ai.generate.
   * Only the user can change these settings. */
  controls(options?: { signal?: AbortSignal }): Promise<AIControlState>;
}
