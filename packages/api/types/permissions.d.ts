import type { Disposable } from "./common.js";
import type { Capability } from "./manifest.js";

/** A capability, or a server such as "net:api.example.org" or
 * "net:localhost:8080", without a scheme. "ai.tools.network" lets chat run the
 * plugin's tools that contact servers. */
export type Permission = Capability | "ai.tools.network" | `net:${string}`;

/**
 * What the user allows beyond the installation: `optionalCapabilities` of the
 * manifest, and servers if its `hosts` contains "*" or is missing. The user can
 * also take `ai.generate`, `ai.tools`, `access.read`, `docs.delete`, `links.*`, `grants.*`, `invites.*`, `membership.*` and `history.*` away
 * from a plugin that requires them. Available
 * with `env.supports("permissions")`.
 *
 * Answers are kept on this device for one account. An update that asks for
 * more than the version they were given to starts over. In older hosts, every
 * update does. The user can change them at any time under Settings → Plugins →
 * Details, which also lists refused servers. Taking a permission away ends
 * running requests and sockets, and methods fail with `permission_denied`.
 */
export interface Permissions {
  /** Whether the plugin may use this now. Never asks. */
  has(permission: Permission): boolean;
  /**
   * Ask the user, unless it is already allowed. Say why first, and call this
   * in a click handler or a command. After a refusal the host asks again only
   * within 5 seconds of another click, Enter or shortcut, and otherwise
   * resolves to false at once. Requests of `net` never ask again.
   *
   * Rejects with `missing_capability` if the manifest does not declare it.
   */
  request(permission: Permission): Promise<boolean>;
  /** Called with the names that changed, also from another tab. */
  onDidChange(fn: (permissions: Permission[]) => void): Disposable;
}
