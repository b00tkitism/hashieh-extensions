# Add a document header

The SDK 1.1.0 `document-header` feature lets an extension show a live status, a path through other notes and compact buttons beside the page title. Declare `notes.read` and register in `activate` when this grant is available. If the feature is missing, keep the same actions available through ordinary commands.

The active desktop page shows the nearest breadcrumb, status and up to two buttons from the first contribution when space permits. The **Document extensions** button opens all contributions, grouped by extension. Narrow windows and phones use this button and a status dot. Open it by touch, Enter or Space. A dialog provides the full labels and path. Escape or the Close button returns focus to the launcher. Status text is announced to screen readers, including in compact mode.

## Show a status and a parent note

This example adds a session-only toggle for one note and its parent. Supply the four translation keys through your extension's locale files. The callback receives the current workspace and note identity, plus the editor's known read-only state.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export function showReviewHeader(
  ctx: PluginContext,
  workspaceId: string,
  docId: string,
  parent: string,
) {
  if (!ctx.env.supports("document-header") ||
      !ctx.permissions.has("notes.read")) return;

  let watching = false;
  const header = ctx.documentHeader.register({
    id: "review",
    provide(target, signal) {
      signal.throwIfAborted();
      if (target.workspaceId !== workspaceId || target.docId !== docId)
        return null;
      return {
        breadcrumbs: [parent],
        indicator: {
          label: ctx.i18n.t(watching ? "following" : "paused"),
          tone: watching ? "positive" : "neutral",
        },
        controls: [{
          id: "follow",
          label: ctx.i18n.t(watching ? "pause" : "follow"),
          pressed: watching,
        }],
      };
    },
    run(target, id, signal) {
      signal.throwIfAborted();
      if (target.workspaceId === workspaceId && target.docId === docId &&
          id === "follow") watching = !watching;
    },
  });
  const locale = ctx.i18n.onDidChange(() => header.refresh());
  const permissions = ctx.permissions.onDidChange(() => {
    if (!ctx.permissions.has("notes.read")) locale.dispose();
  });
  return {
    dispose() {
      permissions.dispose();
      locale.dispose();
      header.dispose();
    },
  };
}
```

Keep the returned disposable with your extension's other registrations. The host refreshes after each action and coalesces changes to the active note. A toggle keeps the dialog open. Navigation through the workbench closes it, subject to the normal navigation grant and checks. Use `refresh()` for external changes, such as a view preference or a locale update. Return `null` or `undefined` for a page where the contribution does not apply. Avoid storing private content across sessions. Stop asynchronous work promptly when its signal aborts.

## Choose a path and controls

- Provide up to four distinct note IDs in display order, excluding the current note. The host resolves current titles, omits unavailable notes and checks access again when a breadcrumb opens. Paths stay within the current workspace.
- Status tones are `neutral`, `positive`, `warning` and `critical`. Use localized plain text for every title and label. Keep indicator and button labels within 100 UTF-16 units. The host rejects empty labels, line breaks, control characters and directional overrides.
- Each extension can register four contributions with different IDs. Each may offer four controls with distinct IDs. IDs start with an ASCII letter and contain up to 64 ASCII letters, digits, underscores, dots or hyphens. When providing controls, implement `run`. Supply `pressed` for toggles and `disabled` for an unavailable action.
- Set `write: true` for controls that edit a note. Declare and obtain `workspace.write`. The host disables these controls in a read-only editor or without the grant and requires current document update permission before dispatch. Make edits through the relevant SDK write API and pass its expected version where available. Other controls can run on read-only notes.
- A single action runs at a time per mounted contribution. Stale clicks are rejected. The host limits provider work to five seconds and action callbacks to ten seconds. Keep slow work in an explicitly opened panel. No raw HTML, event handlers in the content, CSS or arbitrary URLs are accepted.

## Access and cleanup

Local workspaces can use this feature offline. Cloud headers require a connection and fresh account, membership and note access checks. The host withdraws the contribution if it cannot verify access. It retries interrupted subscriptions a limited number of times. Reconnecting, returning to the note or calling `refresh()` starts another check. Shared previews, Trash and inactive pages have no active document contributions.

Unmounting the page cancels pending work. Disposing a registration, revoking `notes.read` or stopping the extension removes its UI and listeners. Register again after the user restores the read grant. A disposed registration rejects `refresh()` with `closed`.
