import type { RuntimeDiagnostics } from "./runtime-diagnostics.js";
import type { Disposable } from "./common.js";

/**
 * How long one kind of work took. The host records its own calls into your
 * plugin as `prepare`, `load`, `configure`, `activate`, `command:<id>`,
 * `slot:<id>`, `panel`, `view`, `event:<name>`, `service:<method>`,
 * `ai-tool:<id>` and `search:content`. Yours are `task:<name>` and
 * `custom:<name>`.
 *
 * Only durations are kept, never arguments or errors. After 60 names of your
 * own, further ones are counted together as `other`, so do not put document
 * IDs in names.
 */
export interface Timing {
  name: string;
  /** Finished calls. One that is still running is not included. */
  count: number;
  errors: number;
  /** Median and 95th percentile of the last 128 calls. */
  medianMs: number;
  p95Ms: number;
  /** The slowest and the most recent call, and all calls together. */
  maxMs: number;
  lastMs: number;
  totalMs: number;
  /**
   * How long calls kept the page from responding before they first waited for
   * something: all together, and the longest. Work after an `await` is not
   * included, and neither is anything timed with `diagnostics.start`.
   */
  blockedMs: number;
  maxBlockedMs: number;
}

/** Passed to a task, to share the main thread with typing and scrolling. */
export interface TaskControl {
  /**
   * Let input, timers and drawing go first, then continue. Rejects with the
   * signal's reason once the task is cancelled. Checking the signal is not
   * enough in a loop that never yields: nothing can abort it meanwhile.
   */
  yield(): Promise<void>;
  /** Whether about 8 ms have passed since the last yield, or the task was
   * cancelled. Cheap enough to ask for each item. */
  shouldYield(): boolean;
  /** Shown in `diagnostics.snapshot().tasks` and in Settings. */
  progress(done: number, total?: number): void;
}

export interface TaskOptions {
  signal?: AbortSignal;
  /** Cancel with a `timeout` PluginError this long after the task starts. */
  timeoutMs?: number;
  /**
   * `background`, the default, waits until the browser is idle. `user` is for
   * results someone is waiting for: it starts at once, before background
   * tasks, and can use a third slot.
   */
  priority?: "user" | "background";
}

export interface Schedule {
  /** From the end of one run to the start of the next. At least 1. */
  minutes: number;
  /**
   * Also run when the plugin starts or a workspace opens, even if not due.
   * After a failure the next start does not run it any earlier. A run that was
   * cut off because the app closed or the page was reloaded did not fail. If
   * the app crashed or froze during the last two runs, the next start waits
   * too, so that there is time to switch the plugin off.
   */
  runOnStart?: boolean;
  /** Wait while the device knows that it is offline. */
  requiresOnline?: boolean;
  /** Cancel a run that takes longer, and count it as failed. */
  timeoutMs?: number;
}

/**
 * Names have 1 to 160 letters, digits, `_`, `.`, `:` or `-`. An unusable name
 * or option fails with `invalid` before anything is queued.
 */
export interface Tasks {
  /**
   * Run short work on the main thread without getting in the way of typing.
   *
   * ```ts
   * await ctx.tasks.run("index", async (signal, task) => {
   *   for (const [i, note] of notes.entries()) {
   *     index(note);
   *     task.progress(i + 1, notes.length);
   *     if (task.shouldYield()) await task.yield();
   *   }
   * });
   * ```
   *
   * Two tasks run at once and 64 can wait; more reject with `busy`.
   * Cancelling rejects at once, but the task keeps its slot until its function
   * settles, so pass the signal to everything it awaits. Do not wait for
   * another task inside one: if two tasks do, both can wait for a free slot
   * forever. A task that never settles counts as `stalled` until the app is
   * reloaded. Use `createWorker` for heavy computation.
   */
  run<T>(
    name: string,
    fn: (signal: AbortSignal, task: TaskControl) => T | Promise<T>,
    options?: TaskOptions,
  ): Promise<T>;
  /**
   * Repeat work for the open workspace, in one window only. If several tabs
   * or windows of this browser profile or app have the workspace open, one of
   * them runs it and another takes over when that one closes.
   *
   * The time of the last run is kept on this device, so a run that became due
   * while the app was closed starts soon after it opens. Without `runOnStart`
   * the first run comes after one interval. A failed run is logged and tried
   * again after at most 5 minutes, then after ever longer waits, and not
   * before the error's `retryAfterMs`.
   *
   * The signal aborts when the workspace closes, the plugin stops or you
   * dispose the schedule. If `fn` then throws, for example with
   * `signal.throwIfAborted()`, the run is due again. If it returns, its work
   * counts as done, so do not return early. Runs with the same name never
   * overlap: until `fn` settles, also after an abort, no window starts the
   * next one. Pass the signal to everything it awaits.
   *
   * If the page is reloaded or the app is closed during a run, it is tried
   * again after at most 5 minutes, or at the next start with `runOnStart`. The
   * same goes for a run that throws because the browser ends its requests at
   * that moment. Do not catch such an error and return, or the run counts as
   * done.
   *
   * A run starts when the browser is idle. It does not use one of the two
   * places for tasks, so it can wait for `tasks.run`.
   *
   * Nothing runs while the app is closed or suspended by the system, which
   * includes phones in the background. Each device has its own schedule, so
   * send an idempotency key with requests that must not happen twice. Only one
   * window runs `fn`: do not use this to refresh your user interface.
   *
   * Web Locks need HTTPS. On a plain HTTP address two tabs can now and then
   * both run a task.
   */
  every(
    name: string,
    options: Schedule,
    fn: (signal: AbortSignal, task: TaskControl) => unknown,
  ): Disposable;
  /**
   * Run `fn` while no other call with this name is running, in any window of
   * this browser profile or app. Later calls wait in order. Use it inside
   * `every` and in your "Sync now" command, so that both never overlap, or
   * with `scope: "account"` around refreshing a token that all workspaces
   * share. The default scope is the open workspace; without one the call
   * fails with `closed`.
   *
   * Cancelling rejects at once, but others wait until `fn` settles. Calling it
   * again with the same name inside `fn` would wait for itself. It does not
   * cover other devices, or other tabs on a plain HTTP address.
   */
  exclusive<T>(
    name: string,
    fn: (signal: AbortSignal) => T | Promise<T>,
    options?: { signal?: AbortSignal; scope?: "workspace" | "account" },
  ): Promise<T>;
}

export interface TaskStatus {
  name: string;
  /** `stalled` tasks were cancelled but have not stopped. */
  state: "queued" | "running" | "stalled";
  done?: number;
  total?: number;
}

export interface DiagnosticsSnapshot {
  running: number;
  queued: number;
  /** Cancelled tasks that have not stopped, also from before a restart of the
   * plugin. */
  stalled: number;
  /** Every task counted above. */
  tasks: TaskStatus[];
  /** The length of `ctx.subscriptions`. */
  subscriptions: number;
  /**
   * The same registrations by kind, to find what is not disposed: `panel`,
   * `worker`, `schedule`, `event:docs.change`, `onDispose:<label>` and so on.
   * Items you pushed yourself are `subscriptions`. Kinds that start with
   * `host:` belong to the host, which can keep them until the plugin stops.
   * Opening and closing a view should leave the others unchanged.
   */
  resources: Record<string, number>;
  /** Workers that have not been terminated. */
  workers: number;
  /** Calls to your search content providers that rejected or took too long,
   * and those that gave more text than the index keeps. */
  searchProviders: { failed: number; truncated: number };
  timings: Timing[];
}

/** The names follow the same rule as task names. */
export interface Diagnostics extends RuntimeDiagnostics {
  /** Time `fn` until its promise settles. */
  measure<T>(name: string, fn: () => T | Promise<T>): Promise<T>;
  /** Time synchronous work, for example inside `doc.transact`. Returns or
   * throws what `fn` does. */
  measureSync<T>(name: string, fn: () => T): T;
  /** Time work that starts and ends in different places. Call the result once
   * at the end; further calls do nothing. */
  start(name: string): () => void;
  /** Also shown under Settings → Plugins → Details → Performance. */
  snapshot(): DiagnosticsSnapshot;
}

export interface WorkerCallOptions {
  /** Cancelling rejects at once and aborts the method's own signal. A method
   * that is busy computing only stops when you terminate the worker. */
  signal?: AbortSignal;
  /** Buffers to move to the worker instead of copying. */
  transfer?: Transferable[];
  /** Cancel with a `timeout` PluginError after this time, including startup.
   * The default is 60,000 ms. Pass a longer timeout for slow work. */
  timeoutMs?: number;
  onProgress?(value: any): void;
}

/** A standard module worker, with calls for a worker that uses `serveWorker`
 * from "@hashieh-ext/api/worker". */
export interface PluginWorker extends Worker, Disposable {
  /**
   * Call a method of the worker. Rejects with what the method threw, with
   * `not_found` for an unknown method, with `unavailable` if the worker's
   * script fails, and with `closed` once it is terminated. The arguments are
   * copied at once and held until the worker runs `serveWorker`. Expired calls
   * are never dispatched after startup. Each worker accepts up to 64 pending
   * calls. The next fails with `limit` before transferring any buffers.
   */
  call<T = unknown>(
    method: string,
    args?: unknown[],
    options?: WorkerCallOptions,
  ): Promise<T>;
  /** The same as `terminate`. */
  dispose(): void;
}

export interface Workers {
  /**
   * Start a worker from the package. The CLI builds `worker.ts` to
   * `dist/worker.js` and each `workers/<name>.ts` to `dist/workers/<name>.js`;
   * a prebuilt one can be in `assets/`. It ends with the plugin. Terminate it
   * earlier when a view closes: a plugin can have 8 at a time, and one more
   * fails with `limit`.
   */
  createWorker(path: string): PluginWorker;
}
