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
   * Convert settings that an older version of this plugin saved. Without it,
   * a saved value that the new `settings` schema rejects reads as its default.
   *
   * Runs before the first read of the settings, for those of the user and those
   * of the workspace separately, and must not be async. `values` is a copy of
   * what is saved, without defaults. `previousVersion` is the version that saved
   * it, or `0.0.0` if an older AFFiNE did not record that.
   *
   * The result is checked against the schema. It is saved with the next change
   * of a setting; until then an older version, after a rollback or on another
   * device, finds its own values. So this can run again with the same values.
   * If it throws, the saved values are used as they are and the error is shown
   * in the plugin's settings.
   *
   * While members have different versions, each version goes on with its own
   * workspace settings. When an older one changes some, this runs with all its
   * settings, and again with earlier values of the changed ones. What comes out
   * differently is changed here too. An error for earlier values is not reported.
   */
  migrateSettings?(
    values: Record<string, Json>,
    previousVersion: string,
  ): Record<string, Json>;
}
