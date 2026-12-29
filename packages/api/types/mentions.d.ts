import type { Workspace } from "./common.js";

export interface NoteMention {
  /** An active member from people.resolve or people.pick. */
  memberId: string;
  /** A paragraph or list item in the downloaded note. */
  blockId: string;
  /** The full plain text the user saw. The insertion fails if it changed. */
  expectedText: string;
  /** UTF-16 position in expectedText. Never split a character. */
  offset: number;
  mode?: "page" | "edgeless";
}

/** Match the actual mention at offset, including its notification ID if present.
 * Copy it from the latest native mention. Use memberId for the new person. */
export interface NoteMentionUpdate extends NoteMention {
  expectedMention: { member: string; notification?: string };
}

export interface CommentMention {
  memberId: string;
  /** Text surrounding the mention. A newline starts a new paragraph. */
  text: string;
  /** UTF-16 position in text. The mention is inserted at that position. */
  offset: number;
  /** Leave out to create a thread. Pass a root comment ID to reply. */
  threadId?: string;
}

export type MentionResult =
  | { status: "inserted"; updatedAt: number }
  | { status: "updated"; updatedAt: number }
  | { status: "posted"; id: string; threadId: string }
  | { status: "cancelled" };

/** Check env.supports("native-mentions"). These requests are online, require
 * members.read and mentions.notify, and ask the user each time. The recipient
 * must already have access. A request never invites or grants access.
 * Keep drafts on failure. After a timeout, check the note or thread before
 * requesting another notification. */
export interface Mentions {
  /** Also requires workspace.write and the right to edit this note. */
  requestInsert(
    ws: Workspace,
    docId: string,
    input: NoteMention,
    options?: { signal?: AbortSignal },
  ): Promise<Exclude<MentionResult, { status: "posted" | "updated" }>>;
  /** Check env.supports("mention-update"). Also requires notes.read and
   * workspace.write. Changes the recipient in place. The original notification
   * remains. Only the new recipient gets a new notification. */
  requestUpdate(
    ws: Workspace,
    docId: string,
    input: NoteMentionUpdate,
    options?: { signal?: AbortSignal },
  ): Promise<Exclude<MentionResult, { status: "posted" | "inserted" }>>;
  /** Also requires comments.read, comments.write and permission to comment.
   * Up to 4,000 UTF-16 units and 64 paragraphs. Usual thread notices apply. */
  requestComment(
    ws: Workspace,
    docId: string,
    input: CommentMention,
    options?: { signal?: AbortSignal },
  ): Promise<Exclude<MentionResult, { status: "inserted" | "updated" }>>;
}
