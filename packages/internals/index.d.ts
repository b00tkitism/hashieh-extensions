/// <reference path="./generated/aliases.d.ts" />
import type { PluginContext, Disposable } from "@affine-ext/api";
import type { SharedModules } from "./generated/modules";
export type { SharedModules };
export type ViewScope =
  | "page"
  | "edgeless"
  | "preview-page"
  | "preview-edgeless"
  | "mobile-page"
  | "mobile-edgeless";
export type Extension = { setup(di: unknown): void };
export interface ConfigureHost {
  modules: Readonly<SharedModules>;
  editor: {
    registerSchema(schema: import("@blocksuite/affine/store").BlockSchemaType): Disposable;
    registerView(
      scopes: ViewScope[],
      build: (scope: ViewScope) => Extension | Extension[],
    ): Disposable;
    registerStore(build: (scope: "store") => Extension | Extension[]): Disposable;
    onDidCreate<T>(fn: (host: T) => void): Disposable;
  };
  framework: {
    configure<T = import("@toeverything/infra").Framework>(fn: (framework: T) => void): Disposable;
    get<T>(identifier: unknown): T;
  };
}
export type InternalsContext = PluginContext &
  Omit<ConfigureHost, "framework" | "editor"> & {
    framework: Pick<ConfigureHost["framework"], "get">;
    editor: Omit<ConfigureHost["editor"], "registerSchema">;
  };
