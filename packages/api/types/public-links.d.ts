import type { Workspace } from "./common.js";

export type PublicationMode = "page" | "edgeless";

export type PublicationState =
  | { published: false }
  | { published: true; mode: PublicationMode };

export interface PublishedNote {
  id: string;
  mode: PublicationMode;
}

export interface PublicLinkPage {
  /** No titles, URLs or total counts. */
  items: PublishedNote[];
  /** Continue after this ID. Absent at the end. */
  nextAfter?: string;
}

/**
 * Current cloud workspace only. Feature check: env.supports("public-links").
 * Every method needs links.read. Approved writes are never queued for
 * reconnect or automatically retried. Each change or copy also requires the user's approval in the host.
 * A stale review needs a fresh lookup and a new user decision.
 *
 * The URL is shown and copied by the host. A note's address alone says
 * nothing about whether an anonymous visitor can currently read it.
 */
export interface PublicLinks {
  /** Current publication setting. Workspace policy can still block sharing. */
  get(
    workspace: Workspace,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<PublicationState>;
  /** One page in note ID order, default 25, maximum 50. Refresh after changes. */
  list(
    workspace: Workspace,
    options?: { after?: string; limit?: number; signal?: AbortSignal },
  ): Promise<PublicLinkPage>;
  /** Requires links.publish. Only for a private, active note. */
  requestPublish(
    workspace: Workspace,
    id: string,
    mode: PublicationMode,
    options?: { signal?: AbortSignal },
  ): Promise<"published" | "cancelled">;
  /** Requires links.publish. The note must be public in the other mode. */
  requestChangeMode(
    workspace: Workspace,
    id: string,
    mode: PublicationMode,
    options?: { signal?: AbortSignal },
  ): Promise<"changed" | "cancelled">;
  /** Requires links.copy. The user must be able to read the public note. */
  requestCopy(
    workspace: Workspace,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<"copied" | "cancelled">;
  /** Requires links.publish. A published note in Trash can be revoked too. */
  requestRevoke(
    workspace: Workspace,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<"revoked" | "cancelled">;
}
