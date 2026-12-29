# AI controls and history

Open [Review access](publishing.md#review-access) from the command palette or mobile tools sheet. Expand the extension and choose **AI controls and history**. This panel identifies the extension by ID. It shows the allowance, model preferences and recent activity for the active account on this device. The host checks a user's saved choices before dispatch. Extensions can read their own allowance but cannot change it through the SDK.

## Set an allowance

The default is 100 requests per extension per UTC day. Enter a whole number from 0 to 10,000. Zero stops generation and semantic search. Changing the daily limit keeps the current count. If another window changed the policy, refresh before saving again.

The allowance covers this account's workspaces and windows in the same browser profile or native client. Another device or profile has a separate allowance. The AI server checks the account, workspace access and provider quotas independently. Its requests carry no authenticated extension identity, so AFFiNE cannot pool an extension's daily limit across devices. The device clock determines midnight UTC. The counter measures requests and does not estimate tokens or price.

Each `ctx.ai.generate`, `ctx.ai.stream`, `ctx.ai.chat` or `ctx.search.semantic` dispatch consumes one request, including each follow-up round of chat. The host charges only once for a generated answer, regardless of chunk count. A failed, interrupted or cancelled attempt still counts once reserved for dispatch because the server may have received it. A blocked request cannot reach the model. Availability and quota checks, review dialogs, and drafts that the user decides whether to send consume no extension allowance.

## Approve a model

The default permits AFFiNE's automatic or preferred model. Clear that option and choose **Load available models** to ask the workspace server for the managed model list. Loading the list sends no prompt. Check the models you approve and save. Choose up to 64 models. The host uses the preferred model if approved and available, then the first available approval. Unavailable selections remain visible and removable after refresh.

If the host cannot establish an approved route, it refuses the request. Older servers and deployments with no managed model choices cannot use an explicit list. Explicit approvals also block semantic search because its server route has no model selector. A policy change interrupts active requests. A server may already have processed a request before cancellation reached it.

## Read the allowance

On SDK 1.1.0 or later, check `ctx.env.supports("ai-controls")` and the `ai.generate` grant. The method is local and can work offline. Read again before showing remaining requests. Another window may spend the last one between a read and a dispatch.

```ts
import type { AIControlState, PluginContext } from "@hashieh-ext/api";

export async function readAllowance(
  ctx: PluginContext,
  signal: AbortSignal,
): Promise<{ remaining: number; reset: Date } | undefined> {
  if (!ctx.env.supports("ai-controls") ||
      !ctx.permissions.has("ai.generate")) return;
  const state: AIControlState = await ctx.ai.controls({ signal });
  return {
    remaining: Math.max(0, state.dailyLimit - state.requestsToday),
    reset: new Date(state.resetsAt),
  };
}
```

`approvedModels` is `null` for automatic or preferred routing. `usage` contains up to 100 dispatched requests, newest first. Each row has the extension ID and version, request time `at` in epoch milliseconds, kind (`text`, `chat` or `search`), status and managed model ID if known. A `null` model denotes automatic routing. The status starts at `started` and can become `complete`, `failed` or `cancelled`. A crash or interrupted final save can leave the outcome unknown at `started`.

The host panel also shows outcomes of approved, declined, expired and failed reviews, including changes suggested from native chats. Undo from a review replaces the recorded outcome. The extension's history excludes these reviews. Neither list includes message text, prompts, note contents, tool arguments or credentials. The panel combines the two lists and displays the most recent 100 entries. Refresh the panel to see subsequent activity.

## Handle changes and errors

- `ctx.ai.onDidChangeAvailability` signals a policy change, exhaustion and the UTC reset of an exhausted allowance. Dispose the subscription with the UI. Recheck availability before enabling an action.
- For `quota`, inspect `ctx.ai.controls()` for an exhausted device allowance. `ctx.ai.quota()` reports the provider's separate account quota. Do not retry automatically.
- Treat `permission_denied` as a revoked grant or disallowed model, and `stale_context` as a changed account, workspace or active policy. A cancelled read reports `cancelled`.
- If the local policy cannot be read or a request cannot be charged safely, the host refuses dispatch. Keep the user's work and let them retry when storage and the provider are available. The `ai.generate` grant confers no automatic access to any chat history.
