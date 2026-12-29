import type { Workspace } from "./common.js";

export type IntegrationService = "calendar" | "readwise";

export interface IntegrationStatus {
  service: IntegrationService;
  /** A selected provider or a saved connection, without a live provider probe. */
  connection: "configured" | "disconnected";
  /** Which native setup and sync paths exist on this device. */
  settings: boolean;
  sync: "automatic" | "review" | "unavailable";
}

export type IntegrationSyncResult = "completed" | "cancelled";

type Options = { signal?: AbortSignal };

/** Feature integrations. The host keeps all credentials and imported data private. */
export interface Integrations {
  status(
    ws: Workspace,
    service: IntegrationService,
    options?: Options,
  ): Promise<IntegrationStatus>;
  openSettings(
    ws: Workspace,
    service: IntegrationService,
    options?: Options,
  ): Promise<{ status: "opened" }>;
  /** Readwise opens its native highlight review. Calendar refresh is automatic. */
  requestSync(
    ws: Workspace,
    service: IntegrationService,
    options?: Options,
  ): Promise<IntegrationSyncResult>;
}

export {};
