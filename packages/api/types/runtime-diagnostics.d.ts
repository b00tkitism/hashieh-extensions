import type { Platform } from "./common.js";

export type RuntimeStatus =
  | "online"
  | "offline"
  | "local"
  | "connecting"
  | "reconnecting"
  | "unknown"
  | "denied"
  | "unavailable";

export interface RuntimeStorageUsage {
  /** A partial read is a lower bound. Unavailable or denied has no count. */
  readonly status: "ready" | "partial" | "denied" | "unavailable";
  /** Estimated encoded bytes of this extension's own data. */
  readonly bytes: number | null;
}

export type RuntimeFeature =
  | "desktop-backups"
  | "system-shortcuts"
  | "mobile-actions"
  | "native-actions"
  | "local-collections";

export type RuntimeRecovery =
  | "refresh"
  | "reconnect"
  | "permissions"
  | "tasks"
  | "event-help"
  | "storage-help"
  | "desktop"
  | "mobile"
  | "native";

export interface RuntimeOptions {
  readonly signal?: AbortSignal;
}

export interface RuntimeReport {
  readonly platform: Platform;
  /** Browser or app network hint. */
  readonly device: "online" | "offline" | "unknown";
  /** Connection of the active workspace, subject to sync.read. */
  readonly workspace: RuntimeStatus;
  /** This plugin's task queue, including stalled work from a previous activation. */
  readonly queued: number;
  readonly running: number;
  readonly stalled: number;
  /** Retried schedules actually started in this activation and workspace session. */
  readonly scheduledRetries: number;
  /** Schedules waiting to retry in this window. */
  readonly retriesWaiting: number;
  /** Deliveries to monitored event callbacks that threw or rejected in this session. */
  readonly droppedEvents: number;
  /** UTF-8 bytes of the storage.device entries, subject to storage. */
  readonly deviceStorage: RuntimeStorageUsage;
  /** Current workspace local collection data and history, subject to storage. */
  readonly localCollections: RuntimeStorageUsage;
  /** Platform services missing in this client, independent of plugin permissions. */
  readonly unsupported: readonly RuntimeFeature[];
  /** Suggested user actions. No operation is performed. */
  readonly recovery: readonly RuntimeRecovery[];
}

/** Feature runtime-diagnostics. A point-in-time report for this extension only. */
export interface RuntimeDiagnostics {
  runtime(options?: RuntimeOptions): Promise<RuntimeReport>;
}
