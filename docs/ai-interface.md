# Chat extensions

Use `ctx.env.supports("ai-interface")` and the `ai.interface` grant on SDK 1.1.0 or later. A user opens **Chat extensions** in an available native AI composer, selects a named contribution and reviews its contents. AFFiNE shows the extension name and ID on both screens. This works from a keyboard or touch screen, including right-to-left layouts.

| Method on `ctx.ai` | Native behavior after review |
| --- | --- |
| `registerContextSource(ws, source)` | Appends the source title and text to the quoted context. Expand the quote to inspect all of it or remove it before sending. |
| `registerAction(ws, action)` | Appends reusable text to the current prompt. The user can edit it. |
| `registerArtifact(ws, provider)` | Previews a structured document. In a writable note chat, the user can request a second review before inserting blocks. |

The composer preserves the existing prompt, attachments and quoted context. Adding a source or prompt leaves sending to the user. Native model selection, quotas, tool approval and cancellation still apply. The interface grant provides no access to messages, drafts, attached files, model credentials or note contents. Generation, conversation access and tools have separate permissions.

## Register for the current workspace

```ts
import type {
  Disposable, PluginContext, WorkspaceInfo,
} from "@hashieh-ext/api";

export function offerReview(
  ctx: PluginContext,
  ws: WorkspaceInfo,
): Disposable | undefined {
  if (!ctx.env.supports("ai-interface") ||
      !ctx.permissions.has("ai.interface")) return;

  const items: Disposable[] = [];
  const dispose = () => {
    for (const item of items.splice(0)) item.dispose();
  };
  try {
    items.push(ctx.ai.registerContextSource(ws, {
      id: "criteria",
      title: "Review criteria",
      provide(signal) {
        signal.throwIfAborted();
        return "Check accessibility, mobile layouts and recovery after errors.";
      },
    }));
    items.push(ctx.ai.registerAction(ws, {
      id: "review",
      title: "Suggest test cases",
      prepare(signal) {
        signal.throwIfAborted();
        return "Suggest three concrete tests for the proposed change.";
      },
    }));
    items.push(ctx.ai.registerArtifact(ws, {
      id: "template",
      title: "Preview a test report",
      preview(signal) {
        signal.throwIfAborted();
        return {
          title: "Test report",
          parts: [
            { kind: "heading", text: "Results" },
            { kind: "paragraph", text: "Record the device and outcome here." },
          ],
        };
      },
    }));
    return { dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
```

Localize your titles and text. Register only for the open workspace. Dispose registrations when the controls no longer apply. Unloading the extension, revoking its grant or ending the workspace session removes them automatically. If the feature or permission is absent, skip registration.

## Review and cancellation

A provider receives only an `AbortSignal`, after the user chooses the item. It can return its value synchronously or in a promise. Pass the signal to cancellable work, check it after awaits and keep providers free of side effects. Cancellation cannot reverse an extension's own side effects. A provider has 30 seconds to respond. A selection, including its reviews, expires after two minutes. Closing the review, changing the active page or losing access stops pending use. An approved draft remains editable in its native composer.

The host checks membership and current access before use and again at approval. Cloud workspaces require connectivity and permission to read and sync the workspace, use AI and read the current note if present. Shared links are excluded. Some workspaces or devices have no enabled native AI composer. A busy composer or a draft awaiting recovery can temporarily hide the control. Reconnect or finish the pending operation and try again.

Inserting requires `notes.read`, `workspace.write` and permission to edit the current note. Independent chat and read-only notes support preview only. The final review shows the actual change. AFFiNE inserts a level-two title, followed by native level-three headings, paragraphs, quotations or code blocks. The text is literal. An unsuccessful handoff shows a native error, leaving the draft alone. Users may decline the change or undo an approved insertion.

## Limits

- Use up to 16 items per extension and 128 across the host. IDs are unique per extension across all three methods. Start with an ASCII letter and use up to 64 ASCII letters, digits, underscores, dots or hyphens.
- Titles are nonblank single lines of up to 100 UTF-16 units. Body text must be nonblank. Tabs and line breaks are supported. Other control characters, directional overrides and unpaired surrogates are rejected.
- The full prompt fits 8,000 UTF-16 units. The full quote and its Markdown representation each fit 32,768 units. These limits include existing content, source titles and paragraph separators. Oversized additions are refused intact.
- Artifacts use 1–64 parts of kind `heading`, `paragraph`, `quote` or `code`. Each part fits 16,384 UTF-16 units. The title and parts together fit 32,768 units.
