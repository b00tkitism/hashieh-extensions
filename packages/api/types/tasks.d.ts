export interface Timing {
  name: string;
  count: number;
  errors: number;
  medianMs: number;
  p95Ms: number;
}
export interface Tasks {
  /** Idle, cooperative tasks. Use createWorker for CPU-heavy computation. */
  run<T>(
    name: string,
    fn: (signal: AbortSignal) => T | Promise<T>,
    options?: { signal?: AbortSignal },
  ): Promise<T>;
}
export interface Diagnostics {
  measure<T>(name: string, fn: () => T | Promise<T>): Promise<T>;
  snapshot(): {
    running: number;
    queued: number;
    subscriptions: number;
    /** Calls to your search content providers that rejected or took too long,
     * and those that gave more text than the index keeps. */
    searchProviders: { failed: number; truncated: number };
    timings: Timing[];
  };
}
export interface Workers {
  createWorker(path: string): Worker;
}
