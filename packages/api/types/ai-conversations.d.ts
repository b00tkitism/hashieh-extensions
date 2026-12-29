import type { Disposable, Workspace } from "./common.js";

export interface AIConversationOptions {
  readonly signal?: AbortSignal;
}

export interface AIConversationMessage {
  readonly role: "user" | "assistant";
  /** The reviewed text, without files, tools, hidden reasoning or source metadata. */
  readonly text: string;
}

export interface AIConversationEvent {
  /** A change notification never contains new chat text. */
  readonly type: "opened" | "closed" | "changed";
}

export interface SharedAIConversation extends Disposable {
  readonly kind: "conversation" | "message";
  /** A fixed snapshot. Request a new choice to read later messages. */
  readonly messages: readonly AIConversationMessage[];
  readonly signal: AbortSignal;
  onDidChange(listener: (event: AIConversationEvent) => void): Disposable;
  /** Return to this conversation in the native chat. A note chat needs the same open note. */
  reopen(options?: AIConversationOptions): Promise<void>;
}

export interface AIConversations {
  /** Ask the user to select text from the current native chat. Requires
   * ai.conversations and notes.read. Null if the user declines. */
  choose(
    ws: Workspace,
    options?: AIConversationOptions,
  ): Promise<SharedAIConversation | null>;
}
