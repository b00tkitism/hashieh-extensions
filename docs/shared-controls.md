# Shared controls

Check `ctx.env.supports("shared-controls")` before using the badge and
pickers in `ctx.ui.controls`. The controls return DOM elements ready for a
host panel, sidebar or settings page. The picker shows a label, opens a
dialog for the choice and offers a clear button once a value is selected.

| Control        | Input and access                                                    | Result                                |
| -------------- | ------------------------------------------------------------------- | ------------------------------------- |
| `badge`        | Plain text and an optional tone                                     | A status label that announces updates |
| `picker`       | A list of your extension's choices                                  | One choice ID                         |
| `person`       | A connected workspace, `members.read` and access to the member list | One active member ID                  |
| `relationship` | An open workspace and `notes.read`                                  | One currently readable note ID        |
| `date`         | A local calendar value and optional bounds                          | A native date input                   |
| `progress`     | A positive maximum and an optional value                            | A native progress indicator           |

None of these choices writes a note, assigns a person or creates a link.
Make any subsequent edit separately using the required permissions and
the current version of the target.

## Compose a panel

```ts
import type { PluginContext, WorkspaceInfo } from "@hashieh-ext/api";

export function showFields(ctx: PluginContext, ws: WorkspaceInfo) {
  if (!ctx.env.supports("shared-controls")) return;
  const fields = ctx.ui.controls;
  return ctx.ui.openPanel("Plan", (body, panel) => {
    const badge = fields.badge("Planning", { tone: "accent" });
    const progress = fields.progress("Completed steps", { max: 2, value: 0 });
    const day = fields.date("Date", { value: "2026-03-04" });
    const phase = fields.picker(
      "Phase",
      [
        { id: "plan", label: "Planning" },
        { id: "review", label: "In review" },
        { id: "done", label: "Finished" },
      ],
      {
        signal: panel.signal,
        onChange(id) {
          badge.set(
            id === "done" ? "Finished" : "In progress",
            id === "done" ? "success" : "accent",
          );
          progress.set(id === "done" ? 2 : id === "review" ? 1 : 0);
        },
      },
    );
    body.append(badge, progress, day, phase);
    if (ctx.permissions.has("notes.read")) {
      body.append(
        fields.relationship(ws, "Related note", {
          signal: panel.signal,
        }),
      );
    }
    if (ws.kind === "cloud" && ctx.permissions.has("members.read")) {
      body.append(fields.person(ws, "Reviewer", { signal: panel.signal }));
    }
    return {
      dispose() {
        phase.dispose();
      },
    };
  });
}
```

Name every control and use badge text that conveys its meaning without
color. Supported tones are `neutral`, `accent`, `success`, `warning` and
`danger`. Calling `badge.set(text)` keeps the current tone. Calling
`progress.set()` shows an indeterminate indicator. The date input supports
`date`, `datetime-local`, `time` and `month` with the browser's normal
keyboard and touch behavior.

## Manage a selection

Read `picker.value` for the ID or `null`. Await `picker.set(id)` to
resolve a label from existing data, or `picker.set(null)` to clear it.
Only a user change invokes `onChange`. The callback receives the ID, or
`null` after the user clears the control. If several choices have the same
label, give each a unique ID and a distinguishing `detail`.

The extension picker accepts up to 2,048 choices. Labels and choice IDs
are limited to 256 characters and details to 512 characters. Disabled
choices cannot be selected. The picker adds search for lists longer than
five items. Prefer the existing asynchronous `ctx.ui.quickPick` for larger,
query-dependent lists.

The person picker searches active members by name. The relationship
picker pages through authorized notes, 12 at a time, and filters the
current page by title or ID. The host checks a selection again before
returning it. Use Tab to move between controls, arrow keys to reach
choices, Enter to select and Escape to dismiss. Tapping the corresponding
button works on touch devices.

Calling `choose()` opens the same picker and resolves to whether the ID
changed. Dismissing a chooser keeps the previous value. Set
`picker.disabled = true` to cancel an active choice. Concurrent operations
on the same control can reject with `busy`.

## Access and cleanup

Local note choices can work offline. Cloud controls require a live account,
current permissions and a connection. Local workspaces have no member
picker. An inaccessible or deleted target cannot supply a label. A stale
note, including a renamed note, can clear the selection without a user
callback. Read the current value again before applying a change.

Pass a panel signal or call `dispose()` when removing a control. The
control releases listeners, clears the selection and disables itself
when its signal aborts, the extension stops, or the account, workspace
or required grants change. Cloud disconnection and membership changes
can also end a control. Check `picker.signal.aborted` and create a fresh
control after access returns.
