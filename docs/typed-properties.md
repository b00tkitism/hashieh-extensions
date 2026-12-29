# Typed note properties

Use `ctx.env.supports("typed-properties")` before using these fields. Older hosts
can open the note normally. Leave unfamiliar property values in place and offer
to reopen the note on a client with this feature.

A field has a stable workspace ID and an extension-local key. Owners and
administrators with workspace property management rights can define a field
or rename it and its options. Repeating the same definition with the same
option IDs in order returns the user's current labels. A conflicting definition
must use another key. Anyone with permission to read the note and workspace
properties can discover fields using `properties.layout` and read supported
values with `readTyped`. These APIs require `notes.read`. Definitions, renames
and value changes also need `workspace.write`. A value change requires current
permission to edit the note and workspace.

```ts
import type { PluginContext, WorkspaceInfo } from "@hashieh-ext/api";

export async function chooseStage(ctx: PluginContext, ws: WorkspaceInfo, id: string) {
  if (!ctx.env.supports("typed-properties")) return;
  const p = ctx.properties;
  const field = await p.defineTyped(ws, {
    key: "stage", type: "select", name: "Stage",
    options: [{ id: "draft", name: "Draft" }, { id: "final", name: "Final" }],
  });
  const before = await p.readTyped(ws, id, field);
  return p.writeTyped(ws, id, field, {
    expected: before.version, value: { optionId: "draft" },
  });
}
```

A field revision protects the definition. A separate value revision protects
one field on one note. Pass the original revision for each change. A rename
such as `renameTyped(ws, field, { options: [{ id: "draft", name: "In review" }] })`
returns a new definition. Read the value again before editing. The ID in existing
notes and filters stays the same. Different option labels and different note
properties merge independently. The native sync engine resolves simultaneous
offline writes to the same value.

| Type | Value | Native collection conditions |
| --- | --- | --- |
| `person` | `{ personId: "…" }` for one current member | `include` with comma-separated member IDs |
| `select` | `{ optionId: "draft" }` | `is` and `is-not` with an option ID |
| `multiSelect` | `{ optionIds: ["a", "b"] }` | `include-all`, `include-any-of` and their `not-` forms with comma-separated IDs |
| `dateRange` | `{ start: "2026-03-01", end: "2026-03-03" }` | `before` and `after` compare the entire interval with a day. `between` matches overlap with two comma-separated inclusive days. |
| `duration` | `{ milliseconds: 90000 }` with a nonnegative safe integer | `=`, `≠`, `>`, `<`, `≥`, `≤` with integer millisecond strings |
| `url` | `{ url: "https://example.org/" }` with HTTP or HTTPS and no credentials | `is` and `is-not` compare the exact stored string |

All fields accept `null` to clear. Use `is-empty` or `is-not-empty` without an
operand. Comparisons including negative conditions skip missing or incompatible
values. Set the native collection filter's `type` to `"property"` and its `key`
to the field ID. Use `ctx.collections.preview` to check the result before saving.
Choice definitions require 1 to 64 options with distinct IDs of up to 48 letters,
digits, underscores or hyphens. Multi-select values are nonempty and returned
in definition order. Calendar dates use local days without a time zone.

Person values and rules also require `members.read` and current permission to
view the workspace's members. A filter set can name up to 32 distinct members.
A removed member yields `missing: true` and a null value. A saved rule with a
hidden member cannot be read or applied through this API. A local-only workspace
returns `unavailable` for member operations. The older synchronous metadata API
omits typed values.

In a local workspace changes persist on this device. Connected workspaces
require live access and initial sync. A pending sync can report `busy` and a
disconnection can report `offline`. Keep the draft and read again before
retrying, including when a write may already have reached local storage.
On `stale`, reload the field and value and reconcile changes. On `conflict`
with an unreadable stored value, preserve it until a compatible client can
repair it. Invalid input returns `invalid`. Revoked rights return
`permission_denied`. Operations accept an optional abort signal. Cancelling
after a native change has been applied does not roll back the saved edit.
