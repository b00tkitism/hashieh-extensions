// `worker: "threads"`: the module workers of plugins run in node:worker_threads,
// with the parts of a worker scope that message passing needs. Nothing of the
// DOM exists inside, as in a browser, and there is no `importScripts`.
import { resolveObjectURL } from "node:buffer";
import { Worker as Thread } from "node:worker_threads";

// Runs in the thread: a worker scope around the module of the plugin.
const scope = `
const { parentPort, workerData } = require("node:worker_threads");
const target = new EventTarget();
const handlers = {};
Object.assign(globalThis, {
  self: globalThis,
  name: workerData.name,
  addEventListener: target.addEventListener.bind(target),
  removeEventListener: target.removeEventListener.bind(target),
  dispatchEvent: target.dispatchEvent.bind(target),
  postMessage: (data, options) =>
    parentPort.postMessage(data, Array.isArray(options) ? options : options?.transfer),
  close: () => process.exit(0),
});
for (const type of ["message", "messageerror"]) {
  Object.defineProperty(globalThis, "on" + type, {
    get: () => handlers[type] ?? null,
    set(handler) {
      if (handlers[type]) target.removeEventListener(type, handlers[type]);
      handlers[type] = typeof handler === "function" ? handler : undefined;
      if (handlers[type]) target.addEventListener(type, handlers[type]);
    },
  });
}
// As in a browser, an error is told to the page and the worker lives on.
const report = (error) =>
  parentPort.postMessage({
    kitWorkerError: { name: error?.name ?? "Error", message: String(error?.message ?? error) },
  });
process.on("uncaughtException", report);
process.on("unhandledRejection", report);
import("data:text/javascript;base64," + Buffer.from(workerData.code).toString("base64")).then(
  () => parentPort.on("message", (data) => target.dispatchEvent(new MessageEvent("message", { data }))),
  report,
);
`;

/** The `Worker` of a host whose plugins may start workers. */
export function threadWorker() {
  return class Worker extends EventTarget {
    onmessage = null;
    onmessageerror = null;
    onerror = null;
    #thread;
    #queue = [];
    #ended = false;

    constructor(url, { name = "" } = {}) {
      super();
      const blob = resolveObjectURL(String(url).split("#")[0]);
      if (!blob) throw new TypeError(`No worker script at ${url}`);
      blob.text().then(
        (code) => this.#start(code, name),
        (error) => this.#fail(error.message),
      );
    }

    #emit(event) {
      this.dispatchEvent(event);
      this[`on${event.type}`]?.call(this, event);
    }

    #fail(message) {
      if (this.#ended) return;
      this.#emit(
        Object.assign(new Event("error", { cancelable: true }), { message }),
      );
    }

    #start(code, name) {
      if (this.#ended) return;
      this.#thread = new Thread(scope, {
        eval: true,
        workerData: { code, name },
      });
      this.#thread.on("message", (data) => {
        if (this.#ended) return;
        if (data?.kitWorkerError)
          return this.#fail(data.kitWorkerError.message);
        this.#emit(new MessageEvent("message", { data }));
      });
      this.#thread.on("error", (error) => this.#fail(error.message));
      this.#thread.on("messageerror", () =>
        this.#emit(new MessageEvent("messageerror")),
      );
      for (const [data, transfer] of this.#queue.splice(0)) {
        this.#thread.postMessage(data, transfer);
      }
    }

    postMessage(data, options) {
      if (this.#ended) return;
      const transfer = Array.isArray(options) ? options : options?.transfer;
      // Clones and moves it now, as a browser does, also before the start.
      if (this.#thread) this.#thread.postMessage(data, transfer);
      else this.#queue.push([structuredClone(data, { transfer }), []]);
    }

    terminate() {
      if (this.#ended) return;
      this.#ended = true;
      this.#queue = [];
      this.#thread?.terminate();
    }
  };
}

export function noWorker() {
  throw new Error('Pass worker: "threads" to createWorkspace to run workers');
}
