export interface Network {
  /**
   * The browser's `fetch`, for plugins with the `net` capability. It aborts when
   * the plugin stops.
   *
   * The browser's rules apply on every platform. A service must allow requests
   * from the app's origin (CORS), or this rejects with a TypeError that does not
   * say why. Each web server, the desktop app and the mobile apps have origins of
   * their own, so test them all. For a service without CORS, use a relay of
   * yours. A server on HTTPS cannot reach plain HTTP addresses.
   *
   * The host sends no AFFiNE credentials to other services. Pass
   * `credentials: "omit"` unless you need a service's own cookies.
   */
  fetch(url: string, init?: RequestInit): Promise<Response>;
}
