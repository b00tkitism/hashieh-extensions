import type { Disposable, Json } from "./common.js";

export interface Peer {
  id: string;
  name: string;
  data: Record<string, Json>;
}
export interface PresenceUpdate {
  peers: Peer[];
  /** Previous peers absent without an explicit leave. */
  disconnected: string[];
}
export interface Presence {
  peers(blockId: string): Peer[];
  /** One publishing session per plugin in the active document. The host
   * renews idle presence. blockId, session and __affinePulse are reserved. */
  join(
    blockId: string,
    callback: (event: PresenceUpdate) => void,
  ): Disposable & {
    /** False when the publisher has lost ownership or closed. */
    readonly active: boolean;
    update(data: Record<string, Json>): void;
  };
}
