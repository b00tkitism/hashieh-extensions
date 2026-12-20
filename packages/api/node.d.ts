import type { Json } from "./index";

declare global {
  /** Current renderer during an RPC, or undefined outside a request. */
  var pluginClientId: () => number | undefined;
  var onPluginDisconnect: (fn: (client: number) => void) => () => void;
  var onPluginEvent: (name: string, fn: (...args: Json[]) => void) => () => void;
  var emitPluginEvent: (name: string, ...args: Json[]) => void;
}
