// `worker: "threads"`: the module workers of plugins run in node:worker_threads,
// with the parts of a worker scope that message passing needs. Nothing of the
// DOM exists inside, as in a browser, and there is no `importScripts`.
import { resolveObjectURL } from "node:buffer";
import { MessageChannel, Worker as Thread } from "node:worker_threads";

// Runs in the thread: a worker scope around the module of the plugin.
const scope = `
const { parentPort, workerData } = require("node:worker_threads");
// Transferred ports travel beside the data, for \`event.ports\`.
const send = (data, transfer) =>
  parentPort.postMessage(
    { data, ports: [...(transfer ?? [])].filter((item) => item instanceof MessagePort) },
    transfer,
  );
const target = new EventTarget();
const handlers = {};
Object.assign(globalThis, {
  self: globalThis,
  name: workerData.name,
  addEventListener: target.addEventListener.bind(target),
  removeEventListener: target.removeEventListener.bind(target),
  dispatchEvent: target.dispatchEvent.bind(target),
  postMessage: (data, options) =>
    send(data, Array.isArray(options) ? options : options?.transfer),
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
  () =>
    workerData.inbox
      .on("message", (message) => target.dispatchEvent(new MessageEvent("message", message)))
      .on("messageerror", () => target.dispatchEvent(new MessageEvent("messageerror"))),
  report,
);
`;

/** The `Worker` of a host whose plugins may start workers. */
export function threadWorker() {
  return class Worker extends EventTarget {
    // By event type. Not fields: the EventTarget of a page calls an own
    // property named `on…` by itself.
    #handlers = new Map();
    #thread;
    // To the worker. Messages wait in it until the thread listens.
    #channel = new MessageChannel();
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

    get onmessage() {
      return this.#handlers.get("message")?.handler ?? null;
    }
    set onmessage(handler) {
      this.#handle("message", handler);
    }
    get onmessageerror() {
      return this.#handlers.get("messageerror")?.handler ?? null;
    }
    set onmessageerror(handler) {
      this.#handle("messageerror", handler);
    }
    get onerror() {
      return this.#handlers.get("error")?.handler ?? null;
    }
    set onerror(handler) {
      this.#handle("error", handler);
    }

    // As in a browser, a handler is a listener that keeps its place when
    // another takes it over, and an earlier listener can stop the event.
    #handle(type, handler) {
      let slot = this.#handlers.get(type);
      if (typeof handler !== "function") {
        if (slot) this.removeEventListener(type, slot.listener);
        this.#handlers.delete(type);
        return;
      }
      if (!slot) {
        slot = { listener: (event) => slot.handler.call(this, event) };
        this.#handlers.set(type, slot);
        this.addEventListener(type, slot.listener);
      }
      slot.handler = handler;
    }

    #fail(message) {
      if (this.#ended) return;
      this.dispatchEvent(
        Object.assign(new Event("error", { cancelable: true }), { message }),
      );
    }

    #start(code, name) {
      if (this.#ended) return;
      const { port2: inbox } = this.#channel;
      this.#thread = new Thread(scope, {
        eval: true,
        workerData: { code, name, inbox },
        transferList: [inbox],
      });
      this.#thread.on("message", (message) => {
        if (this.#ended) return;
        if (message.kitWorkerError)
          return this.#fail(message.kitWorkerError.message);
        this.dispatchEvent(new MessageEvent("message", message));
      });
      this.#thread.on("error", (error) => this.#fail(error.message));
      this.#thread.on("messageerror", () =>
        this.dispatchEvent(new MessageEvent("messageerror")),
      );
    }

    postMessage(data, options) {
      if (this.#ended) return;
      const transfer = Array.isArray(options) ? options : options?.transfer;
      const ports = [...(transfer ?? [])].filter(
        (item) => item instanceof MessagePort,
      );
      // Clones and moves it now, as a browser does, also before the start.
      this.#channel.port1.postMessage({ data, ports }, transfer);
    }

    terminate() {
      if (this.#ended) return;
      this.#ended = true;
      this.#channel.port1.close();
      this.#thread?.terminate();
    }
  };
}

export function noWorker() {
  throw new Error('Pass worker: "threads" to createWorkspace to run workers');
}
