# Input rules, validation and completions in native fields

Use `ctx.editor.registerEditingContext` during activation for fields in the current editable note. Check `ctx.env.supports("editing-contexts")` first. On older hosts leave native typing unchanged.

## Pick the fields and permissions

Declare `editor.fields` and `notes.read` for every registration. Include `workspace.write` for input rules or completion choices. A validator can run with only the first two grants. The user must have access to the open note and the field must be editable. Local notes can use these hooks offline. Cloud hooks need a connection for fresh checks.

| Target | Native field | Identifiers |
| --- | --- | --- |
| `document-title` | The title above the note | The page block |
| `database-title` | The database heading | The database block |
| `table-cell` | A text cell in an AFFiNE table | Table block, row and column |
| `database-row-title` | The title cell backed by the row block's text | Database block, row and title column |
| `database-text` | A native rich-text property, including properties exposed as `text` by the SDK | Database block, row and column |

Each callback receives a detached `field` containing `target`, `workspaceId`, `docId` and `blockId`. Cell targets also include `rowId` and `columnId`. Use these IDs to scope a rule to the intended column. For a database row title the row ID identifies the row block.

Mobile AFFiNE normally makes databases read-only. The hooks respect this setting. Document titles and ordinary table cells remain available when editable. Number, select, date, formula and link controls, property headers, previews and public shares are excluded. Use [the paragraph editor hooks](editor.md) for body text.

## Offer feedback while typing

```ts
import type { PluginContext } from "@hashieh-ext/api";

export function registerFieldFeedback(ctx: PluginContext) {
  if (
    !ctx.env.supports("editing-contexts") ||
    !ctx.permissions.has("editor.fields") ||
    !ctx.permissions.has("notes.read")
  ) return;

  return ctx.editor.registerEditingContext({
    id: "title-length",
    targets: ["document-title", "database-title", "database-row-title"],
    validate({ text }) {
      if (text.length > 100) return "Keep this title under 100 characters.";
      return;
    },
  });
}
```

Validation is **advisory**. It sees the committed field string and the caret `offset` in UTF-16 code units. Return a plain message of up to 256 units synchronously, or return nothing. The host displays feedback beside the field and announces it with a live status region. Native input remains intact if validation fails. A successful replacement starts a fresh validation pass. Avoid storing or sending field contents elsewhere.

## Replace a suffix or suggest choices

```ts
import type { PluginContext } from "@hashieh-ext/api";

export function registerCellInput(ctx: PluginContext) {
  if (
    !ctx.env.supports("editing-contexts") ||
    !ctx.permissions.has("editor.fields") ||
    !ctx.permissions.has("notes.read") ||
    !ctx.permissions.has("workspace.write")
  ) return;

  return ctx.editor.registerEditingContext({
    id: "cell-input",
    targets: ["table-cell", "database-text"],
    rule: {
      match: /->/u,
      replace(_match, field) {
        if (field.target === "database-text" && field.columnId !== "details") return;
        return "→";
      },
    },
    completion: {
      trigger: ":",
      provide(query, { signal }) {
        if (signal.aborted) return [];
        return ["Ready", "Review", "Done"]
          .filter(value => value.toLowerCase().startsWith(query.toLowerCase()))
          .map(title => ({ title }));
      },
    },
  });
}
```

A registration can combine all three callbacks. Use a distinct `id` of 1–64 letters, digits, dots, underscores or hyphens. An extension can register up to four contexts. Call `dispose()` on the returned handle when finished. Stopping the extension also releases the hooks.

A rule matches a nonempty suffix of the current line ending at the caret. Return a plain replacement synchronously or return nothing to decline. The first accepted rule takes precedence over completions. A rule runs only for committed, locally typed input, including a completed composition when the exact insertion can be identified. Moving the caret, syncing another user's changes and switching notes do not apply rules.

For a completion, type a trigger after whitespace or punctuation and enter a query. A regular expression can also match a suffix. The first capture supplies the query, or the whole match if there is no capture. Native menus retain `/`, `@`, `[[` and `【【`. A provider can return an array or a promise of up to six choices. Each needs a plain `title` of up to 128 units. Optional `text` replaces the trigger and query, defaulting to the title. Tap a choice, or use the arrow keys and Enter or Tab. Escape dismisses the menu.

## Limits and interruptions

- Rules and completions consider at most 512 units on the current line before the caret. String triggers accept 1–20 units, regular expression sources up to 256 and queries up to 100. Keep patterns simple. The host displays at most 24 choices across providers.
- Replacements need 1–2,048 units of plain text. Keep them on one line. The host preserves the first matched character's ordinary formatting and rejects a range that touches an inline object or code mark, splits a surrogate pair or could remove the separator between two references.
- Use fields up to 65,536 units with at most 4,096 rich-text runs for replacements. Embedded non-string values and missing native text are unsupported. Hooks never initialize a missing intersection in a table.
- Provider work receives an `AbortSignal`. New input, moving the caret, switching fields, disposal and loss of access can cancel it. A provider times out after three seconds. Stop any pending work on abort.
- Shared edits run in a note transaction. The host rechecks the note, field, selection and permissions before writing. A stale result cannot replace newer typing. The original user input remains if a provider fails or an access check cannot finish. After reconnecting, type again to request a new result.
