import type {
  AIConversationEvent,
  AIConversationMessage,
  AIConversationOptions,
  AIConversations,
  PluginContext,
  SharedAIConversation,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function aiConversationsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const service: AIConversations = ctx.conversations;
  let selection: SharedAIConversation | null = null;
  let result: unknown;
  let cancel: AbortController | undefined;
  const events: AIConversationEvent[] = [];
  const close = () => {
    selection?.dispose();
    cancel?.abort();
  };
  ctx.subscriptions.push({ dispose: close });
  const messages = () =>
    selection?.messages.map((message: AIConversationMessage) => ({
      role: message.role,
      text: message.text,
      keys: Object.keys(message).sort(),
    }));
  return {
    conversationsSupported: () =>
      ctx.env.supports("ai-conversations") &&
      ctx.permissions.has("ai.conversations") &&
      ctx.permissions.has("notes.read"),
    createConversationNote: () =>
      ctx.docs.create(workspace(), {
        mode: "page",
        title: "Chat workspace · آزمایشی",
        blocks: [
          { flavour: "affine:paragraph", text: "Conversation source · گفتگو" },
        ],
      }),
    openConversationPanel: () => ctx.ai.openChat(),
    beginConversation() {
      close();
      events.length = 0;
      result = undefined;
      selection = null;
      cancel = new AbortController();
      const options: AIConversationOptions = { signal: cancel.signal };
      void service.choose(workspace(), options).then(
        (chosen) => {
          if (cancel?.signal !== options.signal) {
            chosen?.dispose();
            return;
          }
          selection = chosen;
          chosen?.onDidChange((event: AIConversationEvent) =>
            events.push(event),
          );
          result = {
            value: chosen && { kind: chosen.kind, messages: messages() },
          };
        },
        (error) => {
          if (cancel?.signal === options.signal)
            result = {
              code: error.name === "AbortError" ? error.name : error.code,
              message: error.message,
            };
        },
      );
    },
    async reopenConversation() {
      if (!selection) throw new Error("Missing reviewed chat");
      await selection.reopen({ signal: new AbortController().signal });
    },
    conversationState: () => ({
      result,
      messages: messages(),
      open: !!selection && !selection.signal.aborted,
      events: events.map((event) => ({
        type: event.type,
        keys: Object.keys(event),
      })),
    }),
    cancelConversation: () => cancel?.abort(),
    disposeConversation: () => selection?.dispose(),
  };
}
