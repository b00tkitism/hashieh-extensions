/// <reference path="./generated/aliases.d.ts" />
import type {
  ConfigureHost as StableConfigureHost,
  Disposable,
  PluginContext,
} from "@hashieh-ext/api";
import type { SharedModules } from "./generated/modules";
import type { CoreScopes, CoreServices } from "./services";
export type { SharedModules };
export type * from "./services";
export type ViewScope =
  | "page"
  | "edgeless"
  | "preview-page"
  | "preview-edgeless"
  | "mobile-page"
  | "mobile-edgeless";
export type Extension = { setup(di: unknown): void };
/**
 * What `configure` receives in the internals tier: the stable adapters, and
 * the objects behind them. A plugin can register its blocks with
 * `registerBlock`, keep `ctx.docs` handles that edit them, and add a keymap or
 * canvas tool with `editor.registerView`.
 *
 * List every inline attribute in the manifest, also one that you add with your
 * own view extension. The host reports a missing `registerInline` only for
 * stable plugins.
 */
export interface InternalsConfigureHost extends StableConfigureHost {
  modules: Readonly<SharedModules>;
  /** AFFiNE's service classes. `framework.get(services.DocsService)`. */
  services: CoreServices;
  editor: {
    registerSchema(
      schema: import("@blocksuite/affine/store").BlockSchemaType,
    ): Disposable;
    registerView(
      scopes: ViewScope[],
      build: (scope: ViewScope) => Extension | Extension[],
    ): Disposable;
    registerStore(
      build: (scope: "store") => Extension | Extension[],
    ): Disposable;
    onDidCreate<T>(fn: (host: T) => void): Disposable;
  };
  framework: {
    scopes: CoreScopes;
    configure<T = import("@toeverything/infra").Framework>(
      fn: (framework: T) => void,
    ): Disposable;
    /**
     * Looks in the open page first, then its workspace, then the app. Do not
     * keep the result: another workspace has other instances. Throws a
     * `PluginError`: `unavailable` when there is none or it cannot start, and
     * `invalid` when the argument is neither an identifier nor a named class.
     */
    // First, or a class whose constructor takes services gives `unknown`.
    get<T>(identifier: abstract new (...args: never) => T): T;
    get<T>(identifier: import("@toeverything/infra").GeneralIdentifier<T>): T;
    get<T>(identifier: unknown): T;
  };
}
export type ConfigureHost = InternalsConfigureHost;
export type InternalsContext = PluginContext &
  Pick<InternalsConfigureHost, "modules" | "services"> & {
    framework: Pick<InternalsConfigureHost["framework"], "get">;
    editor: Omit<InternalsConfigureHost["editor"], "registerSchema">;
  };
