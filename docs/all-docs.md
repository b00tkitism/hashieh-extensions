# Add columns and actions to All Docs

The SDK 1.1.0 `all-docs` feature adds extension values to the app's All Docs list, grid and mobile cards. Declare `notes.read`. The host checks the active workspace, account, membership and note visibility. No document IDs are handed to the extension as the user scrolls. Supply data you already hold or read authorized pages through `ctx.docs.catalog`.

## Add a sortable score and a review filter

Pass localized titles and a page of scores belonging to one workspace. Use additional calls to `update` for later pages. The example uses a command that keeps its own panel state and can stop when the action is cancelled.

```ts
import type {
  AllDocsRegistration,
  AllDocsTarget,
  PluginContext,
} from "@hashieh-ext/api";

type Score = { docId: string; score: number; review: boolean };

export function showScores(
  ctx: PluginContext,
  inspect: (target: AllDocsTarget, signal: AbortSignal) => Promise<void>,
): AllDocsRegistration | undefined {
  const ws = ctx.workspaces.current;
  if (!ws || ws.shared ||
      !ctx.env.supports("all-docs") ||
      !ctx.permissions.has("notes.read")) return;

  return ctx.allDocs.register(ws, {
    id: "scores",
    title: ctx.i18n.t("scores"),
    columns: [
      { id: "score", title: ctx.i18n.t("score"), type: "number", sortable: true },
    ],
    filters: [{ id: "review", title: ctx.i18n.t("needsReview") }],
    badges: [{ id: "due", label: ctx.i18n.t("due"), tone: "warning" }],
    actions: [{ id: "inspect", title: ctx.i18n.t("inspect") }],
    async run(target, actionId, signal) {
      signal.throwIfAborted();
      if (target.workspaceId === ws.id && actionId === "inspect")
        await inspect(target, signal);
    },
  });
}

export function applyScores(
  view: AllDocsRegistration,
  page: readonly Score[],
  removed: readonly string[] = [],
) {
  view.update(page.map(({ docId, score, review }) => ({
    docId,
    values: { score },
    filterIds: review ? ["review"] : [],
    badgeIds: review ? ["due"] : [],
  })), removed);
}
```

Store the registration with your extension's other disposables. Dispose it before replacing the definition. After a workspace or account switch, obtain a new registration for the current workspace and discard data belonging to the previous account.

## How the native list behaves

The controls above All Docs choose a column, a filter and an order. The first column is visible by default. Choose **Default** to hide the extra column or clear a sort or filter. Choose an order independently of the visible column. The controls support keyboard and touch. Cells use text and labeled badges so meaning does not depend on color. For narrow screens, use short translated labels.

Native collection rules, temporary filters, pinned collections and grouping run first. Each occurrence of a note stays in its original group. An extension filter includes only rows explicitly marked with its ID. Ordering applies within each group. Numbers sort numerically and strings use locale comparison. Ties keep their existing order, and rows without a value sort last in both directions. Clearing the controls restores the native order. These choices do not rewrite saved collections or display preferences.

Filtering and sorting run before the app virtualizes the list. Only native visible rows and its normal preload region mount. The SDK does not introduce a second page selector or fetch an entire workspace. When using `docs.catalog`, follow `nextAfter` by passing it as `after`, and handle `partial` results without treating them as empty pages. The filter can only match the rows supplied so far.

Use the native row menu to run an action. `target.docId` identifies the row where the menu opened. `target.selectedDocIds` is a detached copy of the app's selection and can be empty or exclude that row. Filtering clears hidden selections. Shift selection follows the displayed list. Never infer consent to edit all selected rows from a click on one of them.

## Access, changes and limits

- Up to two providers per extension and eight total can register. Each provider supports four columns, eight filters, eight badge definitions and four actions. The host displays up to two badges per note.
- Provider and field IDs start with an ASCII letter and contain up to 64 ASCII letters, digits, dots, underscores or hyphens. Keep IDs unique within each list. Titles, labels and text cells are plain text up to 128 UTF-16 units. The host rejects line breaks, controls, directional overrides, invalid IDs, unknown fields, nonfinite numbers and values of the wrong type.
- `update(rows, removeIds)` replaces each named row in full. Other rows remain unchanged. The two arrays accept up to 100 distinct note IDs combined. Invalid batches are rejected atomically. Resident rows across registrations are capped at 4,096 locally or 256 in cloud workspaces, where note access needs live subscriptions. Remove obsolete entries before adding more. An update acknowledges validation and storage of the supplied values, without revealing whether a note exists.
- In a local workspace these contributions can work offline. In the cloud, the host rechecks membership and visibility before displaying submitted data and delivering actions. Unknown, hidden and trashed rows receive no custom values. Access loss, unmount or a disconnected session withdraws the projection. Unrelated quota notices refresh access while keeping current controls available.
- Actions accept at most 32 distinct notes including the clicked row. If any target is stale or no longer readable, the action does not start. Set `write: true` for edits, obtain `workspace.write` and use the relevant SDK write API with an expected version. The host requires fresh document update rights on every target. Sensitive operations still use their own confirmation flows.
- Only one action per provider can run at a time. Honor the signal, stop promptly and finish within ten seconds. An action can update its own rows without aborting itself. Closing the pane, losing access or disposing the provider cancels it. Re-register after the user restores the read grant.

On older hosts, keep ordinary note commands available through `docs.context`.
