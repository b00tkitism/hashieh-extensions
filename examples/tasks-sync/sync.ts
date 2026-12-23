import {
  type Json,
  type ObservableStorage,
  PluginError,
  type PluginContext,
} from "@affine-ext/api";

export type Task = {
  id: string;
  title: string;
  done: boolean;
  version: number;
};
/** An edit that the service has not confirmed. */
export type Change = {
  /** Sent with every attempt, so that the service applies it once. */
  key: string;
  done: boolean;
  /** The version that the user saw. */
  base: number;
  /** Someone else changed the task first. Wait for the user. */
  conflict?: boolean;
  /** The service will not accept this edit. Wait for the user. */
  refused?: boolean;
};

const defaultServer = "https://tasks.example.org";
const taskPrefix = "task:";
const changePrefix = "change:";

/** Retry-After holds seconds or a date. */
function retryAfterMs(response: Response) {
  const value = response.headers.get("retry-after");
  if (!value) return 60_000;
  const seconds = Number(value);
  const ms = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(value) - Date.now();
  return Math.max(1000, Number.isFinite(ms) ? ms : 60_000);
}

export function createSync(ctx: PluginContext) {
  const { net, secrets, settings, tasks } = ctx;
  const store: ObservableStorage = ctx.storage.device;
  let notBefore = 0;
  let running = new AbortController();

  const server = () => String(settings.get("server") || defaultServer);
  // Another server must never get this server's token.
  const tokenKey = () => `token:${new URL(server()).origin}`;
  const read = <T extends Json>(key: string) => store.get(key) as T | undefined;
  const all = <T extends Json>(prefix: string) =>
    Object.entries(store.entries()).flatMap(([key, value]) =>
      key.startsWith(prefix)
        ? [[key.slice(prefix.length), value as T] as const]
        : [],
    );

  async function request(
    path: string,
    signal: AbortSignal,
    init: RequestInit = {},
  ) {
    if (Date.now() < notBefore) {
      throw new PluginError("busy", "The service asked to wait", {
        retryAfterMs: notBefore - Date.now(),
      });
    }
    const address = server();
    if (read("server") !== address) {
      throw new PluginError("stale", "The server was changed. Sync again");
    }
    const token = await secrets.get(tokenKey());
    if (!token)
      throw new PluginError("permission_denied", "Enter an access token");
    const response = await net.fetch(address + path, {
      ...init,
      signal,
      headers: { ...init.headers, authorization: `Bearer ${token}` },
    });
    if (response.status === 429 || response.status === 503) {
      const wait = retryAfterMs(response);
      notBefore = Date.now() + wait;
      // tasks.every() does not run again before this.
      throw new PluginError("busy", "The service is busy", {
        retryAfterMs: wait,
      });
    }
    if (response.status === 401) {
      throw new PluginError(
        "permission_denied",
        "The service refused the access token",
      );
    }
    return response;
  }

  /** Tasks and edits of one account must never reach another. */
  async function checkAccount(signal: AbortSignal) {
    const reset = () => {
      for (const key of Object.keys(store.entries())) store.delete(key);
      store.set("server", server());
    };
    if (read("server") !== server()) reset();
    if (read("checked")) return;
    const response = await request("/me", signal);
    if (!response.ok)
      throw new Error(`Could not read the account: ${response.status}`);
    const { id } = (await response.json()) as { id: string };
    if (read("account") !== id) {
      reset();
      store.set("account", id);
    }
    store.set("checked", true);
  }

  /**
   * Send what the user changed, also if that was offline or before a restart.
   * One edit that fails must not hold up the others. Returns the first failure
   * that may pass by itself.
   */
  async function push(signal: AbortSignal) {
    let failure: Error | undefined;
    for (const [id, change] of all<Change>(changePrefix)) {
      if (change.conflict || change.refused) continue;
      const response = await request(
        `/tasks/${encodeURIComponent(id)}`,
        signal,
        {
          method: "PATCH",
          headers: {
            "content-type": "application/json",
            "idempotency-key": change.key,
            "if-match": String(change.base),
          },
          body: JSON.stringify({ done: change.done }),
        },
      );
      const { status } = response;
      if (status === 404 || status === 410) {
        // Someone deleted the task, so there is nothing left to change.
        store.delete(changePrefix + id);
        store.delete(taskPrefix + id);
        continue;
      }
      if (!response.ok && status !== 412) {
        if (status >= 500 || status === 408) {
          failure ??= new Error(`Could not save a task: ${status}`);
        } else if (read<Change>(changePrefix + id)?.key === change.key) {
          store.set(changePrefix + id, { ...change, refused: true });
        }
        continue;
      }
      const task = (await response.json()) as Task;
      store.set(taskPrefix + id, task);
      // The user may have changed the task again while this was under way.
      const now = read<Change>(changePrefix + id);
      if (!now) continue;
      if (response.ok) {
        if (now.key === change.key) store.delete(changePrefix + id);
        else store.set(changePrefix + id, { ...now, base: task.version });
      } else if (task.done === now.done) {
        store.delete(changePrefix + id);
      } else {
        store.set(changePrefix + id, { ...now, conflict: true });
      }
    }
    return failure;
  }

  /** Read what changed since the last time. */
  async function pull(signal: AbortSignal) {
    for (;;) {
      const cursor = read<string>("cursor") ?? "";
      const response = await request(
        `/tasks?after=${encodeURIComponent(cursor)}`,
        signal,
      );
      if (!response.ok)
        throw new Error(`Could not load tasks: ${response.status}`);
      const page = (await response.json()) as {
        tasks: Task[];
        cursor: string;
        more: boolean;
      };
      signal.throwIfAborted();
      for (const task of page.tasks) store.set(taskPrefix + task.id, task);
      // Last, so that a page which was not saved is read again.
      store.set("cursor", page.cursor);
      if (!page.more) return;
    }
  }

  // The schedule, the command and other tabs must not send a change twice. All
  // workspaces of an account share the token and the stored tasks.
  const alone = (
    fn: (signal: AbortSignal) => Promise<void>,
    signal?: AbortSignal,
  ) => tasks.exclusive("sync", fn, { signal, scope: "account" });

  const sync = (signal?: AbortSignal) =>
    alone(
      async (signal) => {
        await checkAccount(signal);
        const failure = await push(signal);
        await pull(signal);
        if (failure) throw failure;
      },
      AbortSignal.any([running.signal, ...(signal ? [signal] : [])]),
    );

  /** Change the token when no sync is left that could still store something. */
  function changeToken(fn: () => Promise<void>) {
    running.abort();
    running = new AbortController();
    return alone(fn);
  }

  return {
    sync,
    /** Tasks as the user left them, with what is still to be sent. */
    list: () =>
      all<Task>(taskPrefix)
        .map(([id, task]) => {
          const change = read<Change>(changePrefix + id);
          return {
            ...task,
            done: change?.done ?? task.done,
            state: change?.conflict
              ? "conflict"
              : change?.refused
                ? "refused"
                : change
                  ? "waiting"
                  : "saved",
          };
        })
        .sort((a, b) => a.title.localeCompare(b.title)),
    toggle(id: string, done: boolean) {
      const task = read<Task>(taskPrefix + id);
      if (!task) return;
      store.set(changePrefix + id, {
        key: crypto.randomUUID(),
        done,
        base: read<Change>(changePrefix + id)?.base ?? task.version,
      });
    },
    /**
     * Settle a conflict or a refused edit. Keeping the own change applies it to
     * the version that is stored now.
     */
    resolve(id: string, keep: "mine" | "theirs") {
      const task = read<Task>(taskPrefix + id);
      const change = read<Change>(changePrefix + id);
      if (!task || !change) return;
      if (keep === "theirs") store.delete(changePrefix + id);
      else {
        store.set(changePrefix + id, {
          key: crypto.randomUUID(),
          done: change.done,
          base: task.version,
        });
      }
    },
    /** The next sync finds out whose token it is. */
    connect: (token: string) =>
      changeToken(async () => {
        notBefore = 0;
        store.delete("checked");
        await secrets.set(tokenKey(), token.trim());
      }),
    disconnect: () =>
      changeToken(async () => {
        await secrets.delete(tokenKey());
        for (const key of Object.keys(store.entries())) store.delete(key);
      }),
    connected: async () => (await secrets.get(tokenKey())) !== undefined,
    onDidChange: (fn: () => void) => store.onDidChange(fn),
  };
}
