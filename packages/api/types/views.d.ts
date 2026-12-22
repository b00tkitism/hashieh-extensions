import type { Disposable } from "./common.js";
import type { Mount } from "./mount.js";

export interface Slots {
  register<Props = Record<string, unknown>>(
    slot: string,
    mount: Mount<Props>,
  ): Disposable;
}
