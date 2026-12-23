import type { Disposable } from "./common.js";

/** The page's WebSocket. `dispose` closes it with code 1000. */
export type PluginSocket = WebSocket & Disposable;

/**
 * Requests to other services, for plugins with the `net` capability. See
 * docs/network.md for polling, retries, webhooks and a complete example.
 *
 * Only servers in the manifest's `hosts` can be reached. Any other fails with
 * `missing_capability`. If `hosts` contains "*", or is missing, the host asks
 * the user once for each server instead; refused ones fail with
 * `permission_denied`. "*" never covers an AFFiNE server of the user.
 *
 * This tells people what a plugin does and stops mistakes. It is no sandbox:
 * plugins run with the app's own rights, and one that wants to can go around it.
 */
export interface Network {
  /**
   * How requests travel. Check `ctx.env.supports("sockets")` before you use
   * this or `connect` on an older host.
   *
   * - `native`: through the desktop or Android app. A service needs no CORS
   *   headers, every response header can be read, and no Origin is sent.
   * - `browser`: through the page, on web and iOS. A service must allow the
   *   app's origin (CORS). Every web server has another origin, so use a relay
   *   of yours for a service without CORS.
   */
  readonly mode: "native" | "browser";
  /**
   * The same as the browser's `fetch`, for a full http or https address. It
   * also aborts when the plugin stops or the user takes the permission away.
   *
   * No AFFiNE cookie or token is ever sent. `credentials` is "omit" unless you
   * set it, and only browsers can send a service's own cookies; the apps never
   * do. Send tokens in a header, not in the address.
   *
   * It fails with a PluginError: `offline`, `timeout`, or `unavailable` if the
   * service cannot be reached. In a browser that includes a service that does
   * not allow this origin, which the browser does not tell apart. A bad address
   * or option is `invalid`. An HTTP status such as 404 is not a failure.
   *
   * It is `stale` if a file in the body cannot be read, because it changed or
   * was deleted after the user picked it. Ask for the file again. Browsers
   * differ: some send the changed file instead, so do not rely on it to find
   * changes. If the body is a stream that fails, `fetch` rejects with the
   * stream's own error, and not with a PluginError. Send a file itself, not
   * its `stream()`, to get `stale`.
   *
   * A redirect to a server that is not allowed fails. In `native` mode nothing
   * is sent to it. A browser follows redirects by itself, so there the request
   * has already been made.
   *
   * In `native` mode a request body can hold 100 MB. Responses are streamed.
   * Read or cancel each body: one that stays unread for 5 minutes is closed. Of
   * large ones, all plugins together can leave at most 32 unread for longer than
   * 10 seconds, and the oldest are closed. Reading them is then `unavailable`.
   * On HTTPS pages and in the mobile apps, plain HTTP addresses do not work,
   * except in the apps for servers on the local network.
   */
  fetch(url: string | URL, init?: RequestInit): Promise<Response>;
  /**
   * Open a WebSocket to a ws or wss address. Resolves once it is open, or
   * rejects with `unavailable`. Add your listeners at once, before you await
   * anything else, or you can miss messages.
   *
   * It closes when the signal aborts, the plugin stops or the user takes the
   * permission away, but not with the workspace. Nothing opens it again:
   * listen for `close` and wait longer after each failure.
   *
   * A browser sends a service's own cookies along, whatever you do. Sockets to
   * AFFiNE servers are therefore refused, on the web for every port of that
   * host name. Phones close sockets of an app in the background.
   */
  connect(
    url: string | URL,
    options?: { protocols?: string | string[]; signal?: AbortSignal },
  ): Promise<PluginSocket>;
}
