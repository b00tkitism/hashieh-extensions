import type { Workspace } from "./common.js";

export interface DocAccess {
  canRead(
    ws: Workspace,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<boolean>;
}
