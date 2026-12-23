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
    const token = await secrets.get(tokenKey());
    if (!token)
      throw new PluginError("permission_denied", "Enter an access token");
    const response = await net.fetch(server() + path, {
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

  /** Send what the user changed, also if that was offline or before a restart. */
  async function push(signal: AbortSignal) {
    for (const [id, change] of all<Change>(changePrefix)) {
      if (change.conflict) continue;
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
      if (!response.ok && response.status !== 412) {
        throw new Error(`Could not save a task: ${response.status}`);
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

  function clear() {
    for (const key of Object.keys(store.entries())) store.delete(key);
  }

  const sync = (signal?: AbortSignal) =>
    // The schedule, the command and other tabs must not send a change twice.
    tasks.exclusive(
      "sync",
      async (signal) => {
        if (read("server") !== server()) {
          clear();
          store.set("server", server());
        }
        await push(signal);
        await pull(signal);
      },
      { signal },
    );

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
            state: change?.conflict ? "conflict" : change ? "waiting" : "saved",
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
    /** Settle a conflict. Keeping the own change applies it to the new version. */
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
    async connect(token: string) {
      notBefore = 0;
      await secrets.set(tokenKey(), token.trim());
    },
    async disconnect() {
      await secrets.delete(tokenKey());
      clear();
    },
    connected: async () => (await secrets.get(tokenKey())) !== undefined,
    onDidChange: (fn: () => void) => store.onDidChange(fn),
  };
}
