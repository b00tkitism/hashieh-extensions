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
 * Answer `PluginWorker.call()` from a worker. Call it once in worker.ts or
 * workers/*.ts:
 *
 * ```ts
 * import { serveWorker } from "@hashieh-ext/api/worker";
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
 *
 * Calls wait until `serveWorker` runs, so the worker can load something first,
 * for example with `await init()` for WebAssembly. The caller's timeout
 * includes this wait and defaults to 60 seconds. If startup fails and nothing
 * catches the error, the calls fail with `unavailable`. So does any other
 * uncaught error before `serveWorker`; later calls work if it still runs.
 * Import this module before modules of your own that use a top-level `await`.
 */
export function serveWorker(
  // The caller decides what it sends, so each method declares its arguments.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handlers: Record<string, (args: any, call: WorkerCall) => unknown>,
): void;
