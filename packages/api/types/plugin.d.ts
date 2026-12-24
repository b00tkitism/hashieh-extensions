import type { Json } from "./common.js";
import type { PluginContext } from "./context.js";
import type { ConfigureHost } from "./custom-blocks.js";

/** `PluginContext.plugin`. */
export interface PluginInfo {
  readonly id: string;
  readonly version: string;
  /**
   * Why the plugin starts now, compared with the last start in this account on
   * this device that succeeded:
   *
   * - `install`: there was none, or its data was removed since.
   * - `update`: other files ran then. The version can be the same.
   * - `rollback`: a newer version ran then.
   * - `startup`: the same files ran then. Enabling the plugin again also counts.
   *
   * Use it for a short note about what is new. If `activate` throws or stops
   * early, the next start reports the same reason again. With several windows
   * open, more than one can report it. On a published page it is `install`.
   */
  readonly activationReason: "install" | "update" | "rollback" | "startup";
  /** The version that ran then. Only for an update and a rollback. */
  readonly previousVersion?: string;
}

/** What the module named by `main` can export. */
export interface PluginModule {
  /** Runs before the editor exists, and must not be async. */
  configure?(host: ConfigureHost): void;
  /**
   * The result is what other plugins get from `plugins.getExtension`.
   *
   * It has 10 seconds. A start that takes longer or throws is a failed start,
   * and after three in a row the plugin stays off until the user enables it.
   * So register commands, views and providers first, and do not wait for a
   * server: a phone on a slow or lost connection would fail here although the
   * plugin works. Start that work without awaiting it, pass it `ctx.signal`,
   * and report its errors to the user.
   *
   * ```ts
   * export function activate(ctx: PluginContext) {
   *   ctx.commands.register("org.example.sync.now", () => sync(ctx));
   *   sync(ctx).catch((error) => ctx.log.warn("First sync failed", error));
   * }
   * ```
   */
  activate?(context: PluginContext): unknown;
  /**
   * Convert settings that a version with a lower `settingsVersion` in its
   * manifest saved. Without it they are used as they are. Either way, a value
   * that the `settings` schema rejects does not count: the setting has its value
   * from an older format, or its default.
   *
   * Runs before the first read of the settings and after older ones change, for
   * those of the user and those of the workspace separately, and must not be
   * async. It runs once for each older format with saved settings:
   * `previousSettingsVersion` is that format, and `values` a copy of what users
   * changed there. Of the results, the one from the newest format counts for
   * each setting.
   *
   * Leave out what is missing in `values`. The schema supplies the default, and a
   * value from you would hide what users saved in an even older format.
   *
   * The result is never saved. It counts for every setting that nobody has
   * changed in the new format yet, so a change by a member with an older version
   * still arrives here. An older version keeps its own settings, also after a
   * rollback, and never sees those of a newer format.
   *
   * If it throws, the saved values of that format are used as they are and the
   * error is shown in the plugin's settings.
   */
  migrateSettings?(
    values: Record<string, Json>,
    previousSettingsVersion: number,
  ): Record<string, Json>;
}
