import type { RecordData } from "./structured-records.js";

/** Only explicitly listed scalar fields may be cached, for at most 900 seconds. */
export interface RecordOfflinePolicy {
  type: string;
  fields: readonly string[];
  seconds: number;
  /** Offer explicit device storage for a page of these fields. Defaults to false. */
  persistent?: boolean;
}

export interface RecordCache {
  /** True when a separately approved device copy exists at acquisition. */
  readonly persistent: boolean;
  readonly count: number;
  readonly expiresAt: number;
  read(): Promise<RecordData[]>;
  dispose(): void;
}
