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
  /** The result is what other plugins get from `plugins.getExtension`. */
  activate?(context: PluginContext): unknown;
  /**
   * Convert settings that a version with a lower `settingsVersion` in its
   * manifest saved. Without it they are used as they are. Either way, a value
   * that the `settings` schema rejects reads as its default.
   *
   * Runs before the first read of the settings and after older ones change, for
   * those of the user and those of the workspace separately, and must not be
   * async. `values` is a copy of what users changed in the newest older format,
   * so a setting that has its default is missing: handle that.
   * `previousSettingsVersion` is that format.
   *
   * The result is never saved. It counts for every setting that nobody has
   * changed in the new format yet, so a change by a member with an older version
   * still arrives here. An older version keeps its own settings, also after a
   * rollback, and never sees those of a newer format.
   *
   * If it throws, the saved values are used as they are and the error is shown
   * in the plugin's settings.
   */
  migrateSettings?(
    values: Record<string, Json>,
    previousSettingsVersion: number,
  ): Record<string, Json>;
}
