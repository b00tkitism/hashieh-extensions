import type { RecordData } from "./structured-records.js";

/** Only explicitly listed scalar fields may be cached, for at most 900 seconds. */
export interface RecordOfflinePolicy {
  type: string;
  fields: readonly string[];
  seconds: number;
}

export interface RecordCache {
  readonly count: number;
  readonly expiresAt: number;
  read(): Promise<RecordData[]>;
  dispose(): void;
}
