import type {} from "@hashieh-ext/api";

/**
 * What Live counter offers to other plugins. It has to run, so call
 * `ctx.plugins.activate("org.example.live-counter")` first.
 */
export type LiveCounterServices = {
  /** Clicks since the plugin started, on this device. */
  count(): number;
};
export type LiveCounterEvents = {
  /** After each click on this device. */
  added: { doc: string; block: string; count: number };
};

declare module "@hashieh-ext/api" {
  interface PluginContracts {
    "org.example.live-counter": {
      services: LiveCounterServices;
      events: LiveCounterEvents;
    };
  }
}
