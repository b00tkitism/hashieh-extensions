import { PluginError } from "./errors.js";

// The other side is worker-calls.ts in the host.
const describe = (error) => ({
  name: String(error?.name ?? "Error"),
  message: String(error?.message ?? error),
  stack: error?.stack,
  code: typeof error?.code === "string" ? error.code : undefined,
  retryAfterMs: error?.retryAfterMs,
});

export function serveWorker(handlers) {
  const running = new Map();

  async function run({ id, method, args }) {
    const controller = new AbortController();
    running.set(id, controller);
    let moved = [];
    const send = (affineExt, value, transfer = []) => {
      if (!controller.signal.aborted) {
        postMessage({ affineExt, id, value }, transfer);
      }
    };
    try {
      if (!Object.hasOwn(handlers, method)) {
        throw new PluginError("not_found", `Unknown worker method: ${method}`);
      }
      const value = await handlers[method](args, {
        signal: controller.signal,
        progress: (value, transfer) => send("progress", value, transfer),
        transfer(items) {
          moved = items;
        },
      });
      send("result", value, moved);
    } catch (error) {
      if (!controller.signal.aborted) {
        postMessage({ affineExt: "error", id, error: describe(error) });
      }
    } finally {
      running.delete(id);
    }
  }

  addEventListener("message", (event) => {
    const { data } = event;
    if (data?.affineExt === "call") {
      event.stopImmediatePropagation();
      void run(data);
    } else if (data?.affineExt === "cancel") {
      event.stopImmediatePropagation();
      running.get(data.id)?.abort();
    }
  });
  postMessage({ affineExt: "ready" });
}
