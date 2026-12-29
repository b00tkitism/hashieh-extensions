# Settings destinations and dedicated sections

Use `ctx.settings.open` in a user command to open a specific native settings
screen in this workspace. The `settings-pages` feature and the
`settings.open` permission are required for opening and registering a
section. In a deployment, only explicitly registered sections appear in
Settings. A settings schema or a `settings` slot alone creates no tab.

| Destination | Available on |
| --- | --- |
| `{ page: "appearance" }` | Desktop, browser, mobile web and Android |
| `{ page: "about" }` | All four |
| `{ page: "extensions" }` | [Development builds](publishing.md#development-builds) only. Deployment builds return `unavailable`. |
| `{ page: "shortcuts" }` | Desktop and desktop browser |
| `{ page: "section", id }` | All four, for the caller's own registered section |

An open resolves to `{ status: "opened" }` when the host opens the native
dialog. Opening gives the extension no access to the values of native
settings. There is no general route, arbitrary settings ID, or option to
submit a form automatically. On mobile a direct request goes to the chosen
group. The full mobile settings list also contains the dedicated sections.
Desktop lists them in the settings sidebar. Deployment clients show the
registered section title. Choose a name that identifies the feature.
[Review access](publishing.md#review-access) is a separate user action.

## Choose fields for a section

Declare a settings schema through `contributes.settings` in the manifest.
For example a personal reading preference could be a boolean field named
`hints` and an enum named `density`. Register the section during activation
in the current workspace and offer the open action in response to a user
command.

```ts
import type { PluginContext, Workspace } from "@hashieh-ext/api";

export function readingSettings(ctx: PluginContext, ws: Workspace) {
  if (
    !ctx.env.supports("settings-pages") ||
    !ctx.permissions.has("settings.open")
  ) return;
  const section = ctx.settings.registerSection(ws, {
    id: "reading",
    title: "Reading view",
    keys: ["hints", "density"],
  });
  ctx.subscriptions.push(section);
  return (signal: AbortSignal) =>
    ctx.settings.open(ws, { page: "section", id: "reading" }, { signal });
}
```

Localize the title and optional description. Use 1–80 characters for a title
and at most 256 for the description. Start the ID with a lowercase ASCII
letter. Use lowercase letters, digits and hyphens up to 48 characters.
The host permits four sections per extension and 24 overall. Each section
can show one to 24 different, declared, non-secret personal settings.
Reserved JavaScript property names are rejected. The host generates the
controls, checks the settings schema and saves only when the user asks.
Use `ctx.settings.get` and `onDidChange` to read the preferences. Workspace
settings and secrets stay in their existing flows.

## Cancellation and changes

Opening is local and works offline in the active session. There is no queued
request. The host refuses an occupied dialog with `busy` so unsaved edits
stay visible. Cancelling before dispatch opens nothing. Once open, the user
controls the dialog. Saving merges only the edited fields. When the saved
value of an edited field changes, the form keeps the draft on screen and
offers to use the current value. Other settings keep their latest values.

A missing section or unsupported destination returns `unavailable`. Invalid
fields return `invalid`, a duplicate section ID returns `conflict` and too
many registrations return `limit`. Disposing the registration, changing
workspace or account, withdrawing permission or stopping the extension
removes its section and ends access to the form. Saved preferences survive
removing a section. Register again in the new session.
