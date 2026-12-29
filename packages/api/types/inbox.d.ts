import type { Disposable, Workspace } from "./common.js";

export interface InboxCursor {
  /** Milliseconds since 1970, followed by the notification ID for ties. */
  createdAt: number;
  id: string;
}

export type InboxEntry = InboxCursor & {
  read: boolean;
  senderId: string;
} & (
  | {
      kind:
        | "invitation"
        | "invitation-accepted"
        | "invitation-blocked"
        | "invitation-rejected"
        | "invitation-review-request"
        | "invitation-review-approved"
        | "invitation-review-declined";
    }
  | ({
      docId: string;
      /** Title saved with this notification. */
      title: string;
      mode: "page" | "edgeless";
    } & (
      | { kind: "mention"; blockId?: string; elementId?: string }
      | { kind: "comment" | "comment-mention"; threadId: string; replyId?: string }
    ))
);

export interface InboxPage {
  items: InboxEntry[];
  nextAfter?: InboxCursor;
}

export type InboxUnread =
  | { status: "ready"; count: number }
  | { status: "offline" | "permission_denied" | "unavailable" };

export type InboxDestination =
  | { kind: "note"; docId: string }
  | { kind: "comment"; docId: string; threadId: string };

/** Check env.supports("notification-inbox"). All operations need inbox.read,
 * an active account in this workspace and a server connection. */
export interface Inbox {
  /** Newest first. Pass nextAfter for another page. The default limit is
   * 25 and the maximum is 50. Includes read notifications unless filtered. */
  page(
    ws: Workspace,
    options?: {
      after?: InboxCursor;
      limit?: number;
      unreadOnly?: boolean;
      signal?: AbortSignal;
    },
  ): Promise<InboxPage>;
  /** Only the unread notifications visible in this workspace. */
  unread(ws: Workspace, options?: { signal?: AbortSignal }): Promise<number>;
  /** Current count followed by changes. Clear old counts on any failure.
   * Dispose on view close. Workspace, account and grant changes can end it. */
  watchUnread(ws: Workspace, callback: (state: InboxUnread) => void): Disposable;
  /** Also needs inbox.write. Repeating the request returns changed: false. */
  markRead(
    ws: Workspace,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<{ changed: boolean }>;
  /** Rechecks access and opens the note or thread without marking it read.
   * Opens the note on surfaces without a comment panel. An invitation has
   * no note and rejects with unavailable. */
  open(
    ws: Workspace,
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<InboxDestination>;
}
