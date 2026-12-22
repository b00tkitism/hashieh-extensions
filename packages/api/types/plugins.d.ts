import type { Disposable, Json } from "./common.js";

export interface ProviderStatus {
  status: "missing" | "inactive" | "incompatible" | "available";
  version?: string;
}
export interface PluginServices {
  exports<T>(id: string): T;
  status(id: string): ProviderStatus;
  onDidChange(id: string, fn: (provider: ProviderStatus) => void): Disposable;
  call<T extends Json = Json>(
    id: string,
    method: string,
    ...args: Json[]
  ): Promise<T>;
}
