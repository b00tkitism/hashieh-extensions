/** The second argument of a worker method. */
export interface WorkerCall {
  /**
   * Aborts when the caller cancels or its time limit passes. The message can
   * only arrive while the method waits, so a long loop has to pause for it:
   * `await new Promise((resolve) => setTimeout(resolve))`.
   */
  readonly signal: AbortSignal;
  /** Pass an intermediate value to the caller's `onProgress`. */
  progress(value: unknown, transfer?: Transferable[]): void;
  /** Move these buffers to the caller with the result instead of copying. */
  transfer(items: Transferable[]): void;
}

/**
 * Answer `PluginWorker.call()` from a worker. Call it once, at the top level
 * of worker.ts or workers/*.ts:
 *
 * ```ts
 * import { serveWorker } from "@affine-ext/api/worker";
 *
 * serveWorker({
 *   async count([texts]: [string[]], { signal, progress }) {
 *     …
 *   },
 * });
 * ```
 *
 * A method gets the argument list as its first parameter, and can be
 * asynchronous. What it throws reaches the caller with the same name, message
 * and `code`. Several calls can run at once. Other messages still reach your
 * own `message` listeners.
 */
export function serveWorker(
  // The caller decides what it sends, so each method declares its arguments.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handlers: Record<string, (args: any, call: WorkerCall) => unknown>,
): void;
