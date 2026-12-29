# Add choices to the native editor menus

Use `ctx.editor.registerSuggestionGroup` with SDK 1.1.0. Declare
`editor.suggest`, `notes.read` and `workspace.write`. Reading the search
terms the user types into these menus needs its own permission.

```ts
import type { PluginContext } from "@hashieh-ext/api";

export function offerTeamNotes(ctx: PluginContext, docId: string) {
  if (!ctx.env.supports("editor-suggestions") ||
      !ctx.permissions.has("editor.suggest") ||
      !ctx.permissions.has("notes.read") ||
      !ctx.permissions.has("workspace.write")) return;

  return ctx.editor.registerSuggestionGroup({
    id: "team-notes",
    label: "Team notes",
    picker: "link",
    provide(query, { signal }) {
      if (signal.aborted || !query.toLowerCase().startsWith("team")) return [];
      return [{ kind: "note", docId }];
    },
  });
}
```

The editor opens its own shared menu for `@`, `[[` and `【【` in paragraphs
and lists. Both group types can appear there. Link groups can also suggest
notes for **Insert Link** when it opens on a selected block. Slash commands
keep their existing registration through `ctx.commands`. The app owns the
triggers, ranking of built-in items, selection and dismissal.

| Choice | Mention group | Link group | Insert Link |
| --- | --- | --- | --- |
| `{ kind: "text", text }` | Inserts the displayed text | Hidden | Hidden |
| `{ kind: "note", docId }` | Native note reference | Native note reference | Native note card |
| `{ kind: "url", url }` | Literal HTTPS link | Literal HTTPS link | Hidden |

The app displays the extension ID and group name. The host chooses each note's
actual title and shows its ID. Pick a different readable note from the current
workspace. Supply a canonical HTTPS address without credentials. A text choice
cannot send a notification. Use the built-in people rows or
[`ctx.mentions`](access.md) for a real member mention.

A user can select with the arrow keys and Enter, click or tap a choice, or
dismiss the menu and keep the query. A selection replaces the exact trigger
and query in one undo step. The app preserves the original text if the target
changed or its access check failed. The saved text or link remains readable
after the extension stops. Local edits use ordinary note storage. Shared notes
require a live access check and synchronize through the app.

## Limits and cleanup

- Register up to four groups per extension, each with a unique ID of 1–64
  letters from the English alphabet, digits, dots, underscores or hyphens.
  Group labels allow up to 60 UTF-16 units. Choose localized plain text.
- The provider receives only the query, surface and cancellation signal.
  `surface` is `"inline"` or `"insert-link"`. A query and a text choice
  each allow 128 UTF-16 units. A URL allows 2,048. Inline suggestions
  use paragraphs or list items of up to 65,536 units.
- Return up to six choices within two seconds. Use `signal` to cancel work.
  Invalid or late responses are discarded. Built-in results remain available.
- Closing the menu, changing the query, switching account or workspace,
  withdrawing a required permission and stopping the extension all cancel
  pending work. A result expires after 30 seconds. Type again to refresh it.
  Call `dispose()` on the returned registration to remove the group immediately.
- Duplicate IDs raise `conflict`, malformed registrations raise `invalid`
  and too many groups raise `limit`. On an older host, keep the built-in
  picker available and let the user insert links manually.
