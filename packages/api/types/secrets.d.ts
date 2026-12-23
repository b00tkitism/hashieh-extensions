import type { Disposable } from "./common.js";

/**
 * Secrets of one account, also after another account's workspace opens.
 *
 * While one of the plugin's AI tools runs, `get()` and `keys()` reject with
 * `permission_denied` for the whole plugin, not only inside the tool. On pinned
 * secrets, `set()` and `delete()` still work then: they take effect and resolve
 * when the tool is over, after 10 seconds at most. So a token that a provider
 * has just replaced is not lost. Do not await them inside a tool, which would
 * wait for itself until it times out.
 */
export interface AccountSecrets {
  /**
   * Undefined if nothing was saved, and also if the system no longer has the
   * key, for example after restoring a backup on another device. Ask people to
   * sign in again.
   */
  get(key: string): Promise<string | undefined>;
  /**
   * Resolves when the value is saved. Keys can have 512 characters and values
   * 65,536; a longer value rejects with `limit`. Rejects with `quota` if the
   * device is full and `unavailable` if the key store does not answer. The host
   * never falls back to weaker storage after such a failure.
   */
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}
/**
 * Credentials of this plugin, such as access tokens and API keys. Needs the
 * `storage` capability. Check `ctx.env.supports("secrets")` on older hosts.
 *
 * Values belong to one plugin and one account on this device, like
 * PluginStorage.device. They never sync and never appear in settings, exports
 * or logs of the host. Removing the plugin deletes them. Signing out does not,
 * and neither does disabling the plugin.
 *
 * This protects credentials at rest and from being shared by accident. It is no
 * barrier between plugins: all of them run with the app's own rights.
 *
 * Each call here uses the account that is active when you make it. On desktop,
 * Android and iOS that changes when people open another account's workspace,
 * without a restart of the plugin. Call `pin()` before work that saves a value
 * after an `await`, such as a token refresh. AuthorizeResult.secrets is pinned.
 * Without `pin()`, writes also reject with `permission_denied` while one of the
 * plugin's AI tools runs.
 *
 * Each open tab runs its own copy of the plugin. If a provider replaces the
 * refresh token on each use, refresh inside `navigator.locks.request` and read
 * the token again there, or two tabs can use the same one.
 */
export interface Secrets extends AccountSecrets {
  /**
   * Where values are kept, for a plugin that wants to warn people.
   *
   * - `os`: encrypted with a key that the operating system keeps. Desktop, if
   *   the system has a key store, and Android.
   * - `browser`: in this browser profile without encryption. Web, iOS, and Linux
   *   without a keyring.
   */
  readonly protection: "os" | "browser";
  /** The same secrets, fixed to the account that is active now. */
  pin(): AccountSecrets;
  /**
   * Called with the changed keys after a write in this or another tab, and
   * when a workspace of another account opens on desktop, Android or iOS. Read
   * the values again; they are not part of the event.
   */
  onDidChange(fn: (keys: string[]) => void): Disposable;
}
