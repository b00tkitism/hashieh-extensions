# Share text from a saved AI chat

A person with a saved conversation open in the native chat can share one
message or all the visible chat text with an extension. The host shows
the selection, receiving extension and workspace before asking for
confirmation. Declining either choice returns `null`.

Declare `ai.conversations` and `notes.read` in the manifest. Check both
grants and the `ai-conversations` feature before offering a command. Ask
from a user action while the native chat is visible. This API has no
history search, message generation or send operation.

```ts
import type {
  PluginContext,
  SharedAIConversation,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export async function chooseChat(
  ctx: PluginContext,
  ws: WorkspaceInfo,
  signal: AbortSignal,
  onChange: () => void,
): Promise<SharedAIConversation | null> {
  if (
    !ctx.env.supports("ai-conversations") ||
    !ctx.permissions.has("ai.conversations") ||
    !ctx.permissions.has("notes.read")
  )
    return null;
  const chosen = await ctx.conversations.choose(ws, { signal });
  if (!chosen) return null;
  ctx.subscriptions.push(chosen);
  const listener = chosen.onDidChange((event) => {
    if (event.type === "changed") onChange();
  });
  ctx.subscriptions.push(listener);
  return chosen;
}
```

## What the user shares

The handle's `kind` is `"message"` or `"conversation"`. Each element of
`messages` contains only `role` (`"user"` or `"assistant"`) and `text`.
The frozen array keeps the approved snapshot. Render the content as text.
Keep the user's choice private. The host omits hidden reasoning, tool
activity, attachments, source metadata, drafts and chat identifiers.
Visible text can still contain personal information or links.

The chooser supports one visible native chat, either beside the active note
or on the desktop chat page. It requires sign-in, a live connection and AI
enabled for the workspace. The host checks the same saved session on the
current account before offering a choice and again after confirmation.
The message order, text and known identities must match the open chat.
Cloud workspaces require current read, sync and Copilot permissions.
The chat note and documents named in saved source receipts must be
available, readable and eligible for copying. Shared links, unsaved
conversations, ongoing replies and receipts requiring separate artifacts
cannot be selected.

The host accepts up to 128 history rows, 65,536 text characters and
32 source documents. It declines larger chats without silently truncating
the selection. Each extension may keep four handles, with up to 32 listeners
per handle. Only one chooser can run at a time.

## Follow the selection

`onDidChange` reports `"opened"`, `"closed"` and `"changed"` events for the
approved chat in the native interface. Only the event type is delivered.
A single-message selection follows changes to that message. No new text
becomes readable. Offer another explicit choice to obtain an updated
snapshot. Closing the panel leaves the handle usable while access lasts.

Use `reopen()` from a return-to-chat command. It asks the native interface
to show the same chat and scrolls to the reviewed message when one was
selected. A note chat requires the same note open in the active editor.
The host checks the session and source access again. Switching chats can
fail with `busy` if a draft, selected source or request needs attention.

```ts
import type { SharedAIConversation } from "@hashieh-ext/api";

export async function returnToChat(
  selection: SharedAIConversation,
  signal: AbortSignal,
) {
  if (selection.signal.aborted) return;
  await selection.reopen({ signal });
}
```

Dispose the handle when finished. Aborting the original chooser signal
also disposes a returned handle. The separate signal passed to `reopen`
cancels just that request. Losing access, disconnecting, changing account
or workspace, or stopping the extension ends observation. A stale selection
or a new source outside the approved scope can require a new review.
The handle cannot revoke text already delivered to the extension.
